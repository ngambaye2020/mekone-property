import { adverseActionNotice, assertCents, assertDomain, decide, moveApplication, parseIsoDate } from '@mekone/domain';
import {
  inboxOf,
  keys,
  MANAGER_INBOX,
  type ApplicationRec,
  type MemberRec,
  type NoteRec,
  type Person,
} from '../data/records.ts';
import { create, retrying, update, type Write } from '../data/store.ts';
import type { Actor, Deps } from '../deps.ts';
import { log, metric } from '../log.ts';
import {
  cleanEmail,
  cleanText,
  getApplication,
  getProperty,
  getUnit,
  newId,
  note,
  openApplication,
  requireManager,
  todayFor,
} from './shared.ts';

export interface ApplicationInput {
  unitId: string;
  fullName: string;
  phone: string;
  employer: string;
  statedMonthlyIncomeCents: number;
  desiredMoveIn: string;
  roommates: Person[];
  consentToScreening: boolean;
}

const save = (app: ApplicationRec): Write => update({ ...app, gsi1pk: `APPLICATIONS#${app.status}` });

export async function submitApplication(d: Deps, actor: Actor, input: ApplicationInput): Promise<ApplicationRec> {
  assertDomain(input.consentToScreening, 'BAD_USER_INPUT', 'Screening needs your written consent.');
  const unit = await getUnit(d, input.unitId);
  assertDomain(unit.status === 'AVAILABLE', 'CONFLICT', 'This unit is no longer available.');
  const property = await getProperty(d, unit.propertyId);
  parseIsoDate(input.desiredMoveIn);
  assertDomain(
    input.desiredMoveIn >= (await todayFor(d, property.id)),
    'BAD_USER_INPUT',
    'The move-in date cannot be in the past.',
  );
  assertCents(input.statedMonthlyIncomeCents, 'Monthly income');
  assertDomain(input.roommates.length <= 5, 'BAD_USER_INPUT', 'Add up to 5 roommates.');
  const roommates = input.roommates.map((r) => ({
    name: cleanText(r.name, 'Roommate name', { min: 2, max: 100 }),
    email: cleanEmail(r.email),
  }));
  const emails = new Set([actor.email, ...roommates.map((r) => r.email)]);
  assertDomain(emails.size === roommates.length + 1, 'BAD_USER_INPUT', 'Each person needs their own email address.');
  const mine = await listMyApplications(d, actor);
  assertDomain(
    !mine.some((a) => a.unitId === unit.id && !['DENIED', 'WITHDRAWN'].includes(a.status)),
    'CONFLICT',
    'You already have an open application for this unit.',
  );

  const id = newId();
  const createdAt = d.now().toISOString();
  const needsFee = property.applicationFee > 0;
  const status = needsFee ? 'AWAITING_FEE' : 'SCREENING';
  const write = create<ApplicationRec>({
    ...keys.application(id),
    gsi1pk: `APPLICATIONS#${status}`,
    gsi1sk: createdAt,
    id,
    unitId: unit.id,
    propertyId: property.id,
    unitLabel: `${unit.propertyName}, ${unit.label}`,
    applicant: { name: cleanText(input.fullName, 'Your full name', { min: 2, max: 100 }), email: actor.email },
    phone: cleanText(input.phone, 'Phone', { min: 7, max: 25 }),
    employer: cleanText(input.employer, 'Employer', { max: 120 }),
    statedMonthlyIncome: input.statedMonthlyIncomeCents,
    desiredMoveIn: input.desiredMoveIn,
    roommates,
    consentAt: createdAt,
    createdAt,
    status,
    screening: null,
    income: null,
    reviewReasons: [],
    decidedBy: null,
    decidedAt: null,
    notice: null,
    leaseId: null,
  });
  await d.store.write([write, create<MemberRec>({ ...keys.member(actor.email, 'APPLICATION', id), refId: id })]);
  if (!needsFee) await d.startScreening(id);
  return write.put as ApplicationRec;
}

export async function listMyApplications(d: Deps, actor: Actor): Promise<ApplicationRec[]> {
  const refs = await d.store.query<MemberRec>(inboxOf(actor.email), 'APPLICATION#');
  const apps = await Promise.all(refs.map((r) => getApplication(d, r.refId)));
  return apps.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1));
}

/** The three steps that Step Functions runs. The first two run side by side. */
export async function runScreening(d: Deps, applicationId: string) {
  return d.screening.run(identity(await getApplication(d, applicationId)));
}
export async function runIncomeCheck(d: Deps, applicationId: string) {
  return d.income.verify(identity(await getApplication(d, applicationId)));
}
const identity = (a: ApplicationRec) => ({
  applicationId: a.id,
  fullName: a.applicant.name,
  email: a.applicant.email,
  statedMonthlyIncome: a.statedMonthlyIncome,
});

/** A vendor that still fails after retries arrives here as null, and the application goes to a person. */
export async function recordDecision(
  d: Deps,
  applicationId: string,
  results: Pick<ApplicationRec, 'screening' | 'income'>,
): Promise<void> {
  await retrying(async () => {
    const app = await getApplication(d, applicationId);
    if (app.status !== 'SCREENING') return;
    const [unit, property] = await Promise.all([getUnit(d, app.unitId), getProperty(d, app.propertyId)]);
    const decision = decide({
      ...results,
      monthlyRent: unit.rent,
      roommateCount: app.roommates.length,
      criteria: { minCreditScore: property.minCreditScore, minIncomeMultiple: property.minIncomeMultiple },
    });
    const approved = decision.outcome === 'APPROVE';
    const next: ApplicationRec = {
      ...app,
      ...results,
      status: moveApplication(app.status, approved ? 'APPROVED' : 'NEEDS_REVIEW'),
      reviewReasons: decision.reasons,
      decidedBy: approved ? 'Automatic rules' : null,
      decidedAt: approved ? d.now().toISOString() : null,
    };
    const link = `/applications/${app.id}`;
    await d.store.write([
      save(next),
      approved
        ? note(d, inboxOf(app.applicant.email), 'Application approved', `Reserve ${app.unitLabel} now.`, link)
        : note(d, MANAGER_INBOX, 'Application needs review', `${app.applicant.name}, ${app.unitLabel}`, link),
    ]);
    metric(approved ? 'ApplicationAutoApproved' : 'ApplicationFlagged');
    log.info('Application decided by rules', { applicationId, outcome: decision.outcome });
  });
}

export async function decideApplication(
  d: Deps,
  actor: Actor,
  id: string,
  approve: boolean,
  reason: string,
): Promise<ApplicationRec> {
  requireManager(actor);
  const app = await getApplication(d, id);
  const next: ApplicationRec = {
    ...app,
    status: moveApplication(app.status, approve ? 'APPROVED' : 'DENIED'),
    decidedBy: actor.email,
    decidedAt: d.now().toISOString(),
    notice: approve
      ? null
      : adverseActionNotice({
          applicantName: app.applicant.name,
          unitLabel: app.unitLabel,
          reason: cleanText(reason, 'The reason', { min: 10, max: 500 }),
        }),
  };
  const title = approve ? 'Application approved' : 'Decision on your application';
  const body = approve
    ? `Reserve ${app.unitLabel} now.`
    : 'Your application was not approved. Open it to read the notice.';
  await d.store.write([save(next), note(d, inboxOf(app.applicant.email), title, body, `/applications/${id}`)]);
  return next;
}

export async function withdrawApplication(d: Deps, actor: Actor, id: string): Promise<ApplicationRec> {
  const app = await openApplication(d, actor, id);
  const next = { ...app, status: moveApplication(app.status, 'WITHDRAWN') };
  await d.store.write([save(next)]);
  return next;
}

export async function listApplications(d: Deps, actor: Actor, status: string): Promise<ApplicationRec[]> {
  requireManager(actor);
  return d.store.queryIndex<ApplicationRec>(`APPLICATIONS#${status}`);
}

export async function listNotes(d: Deps, actor: Actor): Promise<NoteRec[]> {
  const inboxes = [inboxOf(actor.email), ...(actor.isManager ? [MANAGER_INBOX] : [])];
  const notes = (await Promise.all(inboxes.map((i) => d.store.query<NoteRec>(i, 'NOTE#')))).flat();
  return notes.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 30);
}
