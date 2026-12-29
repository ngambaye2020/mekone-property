import { createHash } from 'node:crypto';
import { formatUsd, type Deduction, type DepositSettlement } from '@mekone/domain';
import { PDFDocument, StandardFonts, type PDFFont } from 'pdf-lib';
import type { PropertyRec, Signer, UnitRec } from '../data/records.ts';

type Block = { heading: string } | { text: string };

export const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** The built-in PDF fonts only cover Western European characters, so anything else is replaced. */
function printable(text: string, font: PDFFont): string {
  const known = new Set(font.getCharacterSet());
  const swaps: Record<string, string> = { '\u2010': '-', '\u2011': '-', '\u00a0': ' ' };
  return [...text.normalize('NFC')]
    .map((c) => {
      const fixed = swaps[c] ?? c;
      if (known.has(fixed.codePointAt(0) as number)) return fixed;
      const plain = fixed.normalize('NFD').replace(/\p{M}/gu, '');
      return plain && known.has(plain.codePointAt(0) as number) ? plain : '?';
    })
    .join('');
}

async function addPages(pdf: PDFDocument, blocks: Block[]): Promise<void> {
  const [regular, bold] = await Promise.all([
    pdf.embedFont(StandardFonts.Helvetica),
    pdf.embedFont(StandardFonts.HelveticaBold),
  ]);
  const [width, height, margin] = [612, 792, 64];
  let page = pdf.addPage([width, height]);
  let y = height - margin;
  for (const block of blocks) {
    const isHeading = 'heading' in block;
    const font = isHeading ? bold : regular;
    const size = isHeading ? 13 : 11;
    if (isHeading) y -= 8;
    let line = '';
    const lines: string[] = [];
    for (const word of printable(isHeading ? block.heading : block.text, font).split(' ')) {
      const next = line ? `${line} ${word}` : word;
      if (line && font.widthOfTextAtSize(next, size) > width - margin * 2) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    for (const text of lines) {
      if (y < margin) {
        page = pdf.addPage([width, height]);
        y = height - margin;
      }
      page.drawText(text, { x: margin, y, size, font });
      y -= size * 1.45;
    }
    y -= 5;
  }
}

/** SAMPLE LEASE TEXT. Have a lawyer replace it for each state before anyone signs for real. */
export async function leasePdf(l: {
  property: PropertyRec;
  unit: UnitRec;
  tenants: { name: string; email: string }[];
  startDate: string;
  endDate: string;
  firstRent: number;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle(`Lease for ${l.unit.propertyName}, ${l.unit.label}`);
  const many = l.tenants.length > 1;
  await addPages(pdf, [
    { heading: 'Residential lease (sample template, not legal advice)' },
    { text: `Property: ${l.property.name}, ${l.unit.label}, ${l.property.address}` },
    { text: `Tenant${many ? 's' : ''}: ${l.tenants.map((t) => `${t.name} (${t.email})`).join('; ')}` },
    { heading: '1. Term' },
    {
      text: `The lease starts on ${l.startDate} and ends on ${l.endDate}. After that it continues month to month until notice is given.`,
    },
    { heading: '2. Rent' },
    {
      text: `Rent is ${formatUsd(l.unit.rent)} per month, due on the 1st. The first payment is ${formatUsd(l.firstRent)}, which covers ${l.startDate} to the end of that month.`,
    },
    { heading: '3. Security deposit' },
    {
      text: `The deposit is ${formatUsd(l.unit.deposit)}. It is recorded separately from rent. Within ${l.property.depositReturnDays} days after the unit is vacated, the manager returns it with an itemized list of any deductions.`,
    },
    { heading: '4. Condition of the unit' },
    {
      text: 'The tenant completes a photo inspection at move-in. The manager compares the final inspection with it. Normal wear is not charged.',
    },
    { heading: '5. Notice' },
    { text: `The tenant gives at least ${l.property.noticeDays} days of written notice before moving out.` },
    ...(many
      ? [
          { heading: '6. Roommates' },
          { text: 'Each tenant is responsible for the whole rent and the whole deposit, not only a share of it.' },
        ]
      : []),
  ]);
  return pdf.save();
}

/** Adds a page that records who signed, when, and exactly which document they saw. */
export async function signedLeasePdf(original: Uint8Array, hash: string, signers: Signer[]): Promise<Uint8Array> {
  const pdf = await PDFDocument.load(original);
  await addPages(pdf, [
    { heading: 'Signature record' },
    { text: `SHA-256 of the unsigned lease: ${hash.slice(0, 32)} ${hash.slice(32)}` },
    ...signers.map((s) => ({
      text: `Signed electronically by ${s.name} (${s.email}) at ${s.signedAt} from IP address ${s.ip ?? 'unknown'}.`,
    })),
  ]);
  return pdf.save();
}

export async function depositReceiptPdf(r: {
  unitLabel: string;
  tenants: string[];
  vacatedOn: string;
  deadline: string;
  deductions: Deduction[];
  settlement: DepositSettlement;
  issuedOn: string;
}): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  pdf.setTitle('Security deposit statement');
  await addPages(pdf, [
    { heading: 'Security deposit statement' },
    { text: `Unit: ${r.unitLabel}` },
    { text: `Tenants: ${r.tenants.join(', ')}` },
    { text: `Vacated on ${r.vacatedOn}. Return deadline ${r.deadline}. Statement issued on ${r.issuedOn}.` },
    { heading: `Deposit held: ${formatUsd(r.settlement.deposit)}` },
    { heading: 'Deductions' },
    ...(r.deductions.length
      ? r.deductions.map((x) => ({ text: `${x.room}, ${x.item}: ${x.description}. ${formatUsd(x.amount)}` }))
      : [{ text: 'None.' }]),
    { heading: `Total deductions: ${formatUsd(r.settlement.totalDeductions)}` },
    { heading: `Refund: ${formatUsd(r.settlement.refund)}` },
    ...(r.settlement.excess > 0
      ? [{ text: `Deductions above the deposit, owed by the tenant: ${formatUsd(r.settlement.excess)}` }]
      : []),
  ]);
  return pdf.save();
}
