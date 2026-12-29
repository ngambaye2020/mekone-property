import { assertDomain } from './errors.ts';

export const CONDITIONS = ['GOOD', 'WORN', 'DAMAGED', 'MISSING'] as const;
export type Condition = (typeof CONDITIONS)[number];

export interface InspectionItem {
  room: string;
  item: string;
  condition: Condition;
  notes: string;
}

export interface ChecklistRoom {
  room: string;
  items: string[];
}

/** Built from the unit, so move-in and move-out always use the same room and item keys. */
export function checklistFor(unit: { bedrooms: number; bathrooms: number }): ChecklistRoom[] {
  const numbered = (name: string, count: number) =>
    Array.from({ length: count }, (_, i) => (count === 1 ? name : `${name} ${i + 1}`));
  return [
    { room: 'Living room', items: ['Walls and ceiling', 'Floor', 'Windows'] },
    { room: 'Kitchen', items: ['Appliances', 'Counters and cabinets', 'Sink and plumbing'] },
    ...numbered('Bedroom', unit.bedrooms).map((room) => ({ room, items: ['Walls and ceiling', 'Floor', 'Windows'] })),
    ...numbered('Bathroom', Math.ceil(unit.bathrooms)).map((room) => ({
      room,
      items: ['Tub or shower', 'Sink and toilet', 'Floor'],
    })),
  ];
}

export const isOnChecklist = (list: ChecklistRoom[], room: string, item: string): boolean =>
  list.some((r) => r.room === room && r.items.includes(item));

/** Every item needs a condition, and every room needs at least one uploaded photo. */
export function assertInspectionComplete(
  list: ChecklistRoom[],
  items: InspectionItem[],
  photos: { room: string; item: string }[],
): void {
  for (const { room, items: names } of list) {
    for (const item of names) {
      const matches = items.filter((i) => i.room === room && i.item === item);
      assertDomain(matches.length === 1, 'BAD_USER_INPUT', `Set one condition for ${room}, ${item}.`);
    }
    assertDomain(
      photos.some((p) => p.room === room),
      'BAD_USER_INPUT',
      `Add at least one photo of the ${room.toLowerCase()}.`,
    );
  }
  for (const i of items)
    assertDomain(
      isOnChecklist(list, i.room, i.item),
      'BAD_USER_INPUT',
      `${i.room}, ${i.item} is not on the checklist.`,
    );
}

export interface Comparison {
  room: string;
  item: string;
  before: Condition | null;
  after: Condition | null;
  worsened: boolean;
}

export function compareInspections(
  list: ChecklistRoom[],
  moveIn: InspectionItem[],
  moveOut: InspectionItem[],
): Comparison[] {
  const find = (items: InspectionItem[], room: string, item: string) =>
    items.find((i) => i.room === room && i.item === item)?.condition ?? null;
  return list.flatMap(({ room, items }) =>
    items.map((item) => {
      const before = find(moveIn, room, item);
      const after = find(moveOut, room, item);
      const worsened = before !== null && after !== null && CONDITIONS.indexOf(after) > CONDITIONS.indexOf(before);
      return { room, item, before, after, worsened };
    }),
  );
}
