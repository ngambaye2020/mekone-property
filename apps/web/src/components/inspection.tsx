import { useState } from 'react';
import { ErrorNote } from '@/components/common';
import { Button } from '@/components/ui/button';
import { Input, Select } from '@/components/ui/input';
import { graphql } from '@/gql';
import type { Condition, InspectionItemInput, InspectionPhase } from '@/gql/graphql';
import { condition as conditionLabel } from '@/lib/labels';
import { preparePhoto } from '@/lib/photo';
import { useAction } from '@/lib/use-action';

const RequestUpload = graphql(`
  mutation RequestUpload($input: PhotoInput!) {
    requestPhotoUpload(input: $input) {
      photoId
      uploadUrl
    }
  }
`);
const ConfirmUpload = graphql(`
  mutation ConfirmUpload($leaseId: ID!, $photoId: ID!) {
    confirmPhotoUpload(leaseId: $leaseId, photoId: $photoId) {
      id
    }
  }
`);

export interface InspectionPhoto {
  id: string;
  phase: InspectionPhase;
  room: string;
  item: string;
  url: string;
}

const key = (room: string, item: string) => `${room}/${item}`;

/** The same form for move-in and move-out, so every "after" photo sits next to its "before" photo. */
export function InspectionForm(props: {
  leaseId: string;
  phase: InspectionPhase;
  checklist: { room: string; items: string[] }[];
  photos: InspectionPhoto[];
  busy: boolean;
  submitLabel: string;
  onSubmit(items: InspectionItemInput[]): void;
}) {
  const { leaseId, phase, checklist, photos, busy, submitLabel, onSubmit } = props;
  const [conditions, setConditions] = useState<Record<string, Condition>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [uploading, setUploading] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const request = useAction(RequestUpload);
  const confirm = useAction(ConfirmUpload);

  const all = checklist.flatMap((r) => r.items.map((item) => ({ room: r.room, item })));
  const left = all.filter((i) => !conditions[key(i.room, i.item)]).length;
  const roomsWithoutPhoto = checklist.filter((r) => !photos.some((p) => p.phase === phase && p.room === r.room));

  async function upload(room: string, item: string, files: FileList | null) {
    if (!files?.length) return;
    setProblem(null);
    setUploading(key(room, item));
    try {
      for (const file of files) {
        const blob = await preparePhoto(file);
        const input = { leaseId, room, item, contentType: blob.type, sizeBytes: blob.size };
        const ticket = (await request.run({ input }))?.requestPhotoUpload;
        if (!ticket) return;
        const sent = await fetch(ticket.uploadUrl, {
          method: 'PUT',
          body: blob,
          headers: { 'content-type': blob.type },
        });
        if (!sent.ok) throw new Error('The photo did not upload. Check your connection and try again.');
        await confirm.run({ leaseId, photoId: ticket.photoId });
      }
    } catch (e) {
      setProblem(e instanceof Error ? e.message : 'The photo did not upload. Try again.');
    } finally {
      setUploading(null);
    }
  }

  return (
    <form
      className="grid gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(
          all.map(({ room, item }) => ({
            room,
            item,
            condition: conditions[key(room, item)] as Condition,
            notes: notes[key(room, item)] ?? '',
          })),
        );
      }}
    >
      {checklist.map(({ room, items }) => (
        <fieldset key={room} className="grid gap-4">
          <legend className="font-display mb-2 text-lg font-semibold">{room}</legend>
          {items.map((item) => {
            const k = key(room, item);
            const shots = photos.filter((p) => p.room === room && p.item === item);
            return (
              <div key={item} className="grid gap-3 border-t pt-3 sm:grid-cols-[12rem_10rem_1fr_auto] sm:items-center">
                <span className="font-semibold">{item}</span>
                <Select
                  aria-label={`${room}, ${item}: condition`}
                  required
                  value={conditions[k] ?? ''}
                  onChange={(e) => setConditions({ ...conditions, [k]: e.target.value as Condition })}
                >
                  <option value="" disabled>
                    Condition
                  </option>
                  {Object.entries(conditionLabel).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </Select>
                <Input
                  aria-label={`${room}, ${item}: note`}
                  placeholder="Note (optional)"
                  maxLength={500}
                  value={notes[k] ?? ''}
                  onChange={(e) => setNotes({ ...notes, [k]: e.target.value })}
                />
                <label className="inline-flex min-h-11 cursor-pointer items-center justify-center rounded-md border border-input px-4 font-semibold focus-within:outline-3 focus-within:outline-offset-2 focus-within:outline-ring hover:bg-secondary">
                  {uploading === k ? 'Uploading…' : 'Add photo'}
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    aria-label={`${room}, ${item}: add photo`}
                    disabled={uploading !== null}
                    onChange={(e) => {
                      void upload(room, item, e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
                {shots.length > 0 && (
                  <div className="sm:col-span-4">
                    <PhotoRow photos={shots} />
                  </div>
                )}
              </div>
            );
          })}
        </fieldset>
      ))}
      <div className="grid justify-items-start gap-3">
        {(left > 0 || roomsWithoutPhoto.length > 0) && (
          <p className="text-muted-foreground">
            {left > 0 && `${left} item${left === 1 ? '' : 's'} still need a condition. `}
            {roomsWithoutPhoto.length > 0 &&
              `Add a photo for: ${roomsWithoutPhoto.map((r) => r.room.toLowerCase()).join(', ')}.`}
          </p>
        )}
        <ErrorNote error={problem ?? request.error ?? confirm.error} />
        <Button type="submit" disabled={busy || uploading !== null || left > 0 || roomsWithoutPhoto.length > 0}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

export function PhotoRow({ photos }: { photos: InspectionPhoto[] }) {
  return (
    <ul className="flex flex-wrap gap-3">
      {photos.map((p) => {
        const when = p.phase === 'MOVE_IN' ? 'Before' : 'After';
        return (
          <li key={p.id}>
            <a href={p.url} target="_blank" rel="noreferrer">
              <img
                src={p.url}
                alt={`${when}: ${p.room}, ${p.item}`}
                className="h-28 w-36 rounded-md object-cover"
                loading="lazy"
              />
              <span className="text-sm">{when}</span>
            </a>
          </li>
        );
      })}
    </ul>
  );
}
