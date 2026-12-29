import { assertCents, assertDomain } from '@mekone/domain';
import { keys, type PropertyRec, type UnitRec } from '../data/records.ts';
import { create, update } from '../data/store.ts';
import type { Actor, Deps } from '../deps.ts';
import { cleanText, getProperty, getUnit, newId, requireManager } from './shared.ts';

export interface PropertyInput {
  name: string;
  address: string;
  state: string;
  timeZone: string;
  applicationFeeCents: number;
  minCreditScore: number;
  minIncomeMultiple: number;
  depositReturnDays: number;
  noticeDays: number;
}

const between = (value: number, min: number, max: number, label: string) =>
  assertDomain(value >= min && value <= max, 'BAD_USER_INPUT', `${label} must be between ${min} and ${max}.`);

export async function createProperty(d: Deps, actor: Actor, input: PropertyInput): Promise<PropertyRec> {
  requireManager(actor);
  assertDomain(/^[A-Z]{2}$/.test(input.state), 'BAD_USER_INPUT', 'Use the two-letter state code, such as OH.');
  assertDomain(
    Intl.supportedValuesOf('timeZone').includes(input.timeZone),
    'BAD_USER_INPUT',
    'Choose a valid time zone, such as America/New_York.',
  );
  assertCents(input.applicationFeeCents, 'The application fee', { max: 50_000 });
  between(input.minCreditScore, 300, 850, 'The minimum credit score');
  between(input.minIncomeMultiple, 1, 5, 'The income multiple');
  between(input.depositReturnDays, 1, 90, 'The deposit return period');
  between(input.noticeDays, 0, 120, 'The notice period');
  const id = newId();
  const rec = create<PropertyRec>({
    ...keys.property(id),
    gsi1pk: 'PROPERTIES',
    gsi1sk: id,
    id,
    name: cleanText(input.name, 'The property name', { max: 80 }),
    address: cleanText(input.address, 'The address'),
    state: input.state,
    timeZone: input.timeZone,
    applicationFee: input.applicationFeeCents,
    minCreditScore: input.minCreditScore,
    minIncomeMultiple: input.minIncomeMultiple,
    depositReturnDays: input.depositReturnDays,
    noticeDays: input.noticeDays,
  });
  await d.store.write([rec]);
  return rec.put as PropertyRec;
}

export interface UnitInput {
  propertyId: string;
  label: string;
  bedrooms: number;
  bathrooms: number;
  rentCents: number;
  depositCents: number;
}

export async function createUnit(d: Deps, actor: Actor, input: UnitInput): Promise<UnitRec> {
  requireManager(actor);
  const property = await getProperty(d, input.propertyId);
  between(input.bedrooms, 0, 10, 'Bedrooms');
  between(input.bathrooms, 1, 10, 'Bathrooms');
  assertCents(input.rentCents, 'Rent', { min: 100 });
  assertCents(input.depositCents, 'The deposit', { min: 100 });
  const id = newId();
  const rec = create<UnitRec>({
    ...keys.unit(id),
    gsi1pk: 'UNITS',
    gsi1sk: `${property.name}#${input.label}`,
    id,
    propertyId: property.id,
    propertyName: property.name,
    address: property.address,
    label: cleanText(input.label, 'The unit label', { max: 40 }),
    bedrooms: input.bedrooms,
    bathrooms: input.bathrooms,
    rent: input.rentCents,
    deposit: input.depositCents,
    status: 'AVAILABLE',
  });
  await d.store.write([rec]);
  return rec.put as UnitRec;
}

export const listProperties = (d: Deps) => d.store.queryIndex<PropertyRec>('PROPERTIES');
export const listUnits = (d: Deps) => d.store.queryIndex<UnitRec>('UNITS');

/** After a move-out, the unit stays off the market until a manager says it's ready. */
export async function listUnitAgain(d: Deps, actor: Actor, unitId: string): Promise<UnitRec> {
  requireManager(actor);
  const unit = await getUnit(d, unitId);
  assertDomain(unit.status === 'TURNOVER', 'CONFLICT', 'Only a unit being turned over can be listed again.');
  const next: UnitRec = { ...unit, status: 'AVAILABLE' };
  await d.store.write([update(next)]);
  return next;
}
