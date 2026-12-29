import { randomUUID } from 'node:crypto';
import { assertDomain, DomainError, todayIn } from '@mekone/domain';
import {
  inboxOf,
  keys,
  type ApplicationRec,
  type LeaseRec,
  type NoteRec,
  type PropertyRec,
  type UnitRec,
} from '../data/records.ts';
import { create, type Write } from '../data/store.ts';
import type { Actor, Deps } from '../deps.ts';

export const newId = () => randomUUID();

async function load<T>(found: Promise<T | null>, what: string): Promise<T> {
  const rec = await found;
  if (!rec) throw new DomainError('NOT_FOUND', `This ${what} does not exist.`);
  return rec;
}

export const getProperty = (d: Deps, id: string) =>
  load(d.store.get<PropertyRec>(keys.property(id).pk, 'META'), 'property');
export const getUnit = (d: Deps, id: string) => load(d.store.get<UnitRec>(keys.unit(id).pk, 'META'), 'unit');
export const getApplication = (d: Deps, id: string) =>
  load(d.store.get<ApplicationRec>(keys.application(id).pk, 'META'), 'application');
export const getLease = (d: Deps, id: string) => load(d.store.get<LeaseRec>(keys.lease(id).pk, 'META'), 'lease');

export function requireManager(actor: Actor): void {
  assertDomain(actor.isManager, 'FORBIDDEN', 'Only a property manager can do this.');
}

/** People who aren't on the record get "does not exist", so ids can't be probed. */
export async function openApplication(d: Deps, actor: Actor, id: string): Promise<ApplicationRec> {
  const app = await getApplication(d, id);
  assertDomain(actor.isManager || app.applicant.email === actor.email, 'NOT_FOUND', 'This application does not exist.');
  return app;
}

export const isOnLease = (lease: LeaseRec, email: string) => lease.signers.some((s) => s.email === email);

export async function openLease(d: Deps, actor: Actor, id: string): Promise<LeaseRec> {
  const lease = await getLease(d, id);
  assertDomain(actor.isManager || isOnLease(lease, actor.email), 'NOT_FOUND', 'This lease does not exist.');
  return lease;
}

export const primaryTenant = (lease: LeaseRec) => lease.signers[0] as LeaseRec['signers'][number];

export async function todayFor(d: Deps, propertyId: string): Promise<string> {
  return todayIn((await getProperty(d, propertyId)).timeZone, d.now());
}

export function note(
  d: Deps,
  inbox: string,
  title: string,
  body: string,
  link: string,
  id = `${d.now().toISOString()}#${newId()}`,
): Write {
  return create<NoteRec>({ ...keys.note(inbox, id), id, title, body, link, createdAt: d.now().toISOString() });
}

export const noteToAll = (d: Deps, lease: LeaseRec, title: string, body: string): Write[] =>
  lease.signers.map((s) => note(d, inboxOf(s.email), title, body, `/leases/${lease.id}`));

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function cleanEmail(value: string): string {
  const email = value.trim().toLowerCase();
  assertDomain(email.length <= 254 && EMAIL.test(email), 'BAD_USER_INPUT', `"${value}" is not a valid email address.`);
  return email;
}

export function cleanText(value: string, label: string, { min = 1, max = 200 } = {}): string {
  const text = value.trim().replace(/\s+/g, ' ');
  assertDomain(
    text.length >= min && text.length <= max,
    'BAD_USER_INPUT',
    `${label} must be ${min} to ${max} characters long.`,
  );
  return text;
}
