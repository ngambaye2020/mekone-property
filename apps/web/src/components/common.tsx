import { useId, type ComponentProps, type ReactNode } from 'react';
import { useEffect } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import type { Tone } from '@/lib/labels';
import { cn } from '@/lib/utils';

export function Page({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} | MEKONE, Property Management`;
  }, [title]);
  return (
    <div className="grid gap-8">
      <header className="grid gap-2">
        <h1>{title}</h1>
        {intro && <div className="max-w-[65ch] text-lg text-muted-foreground">{intro}</div>}
      </header>
      {children}
    </div>
  );
}

export function Section({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn('grid gap-4 border-t pt-6', className)}>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

export function Field({
  label,
  hint,
  children,
  ...input
}: { label: string; hint?: string; children?: (id: string) => ReactNode } & Omit<ComponentProps<'input'>, 'children'>) {
  const id = useId();
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children ? children(id) : <Input id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...input} />}
      {hint && (
        <p id={`${id}-hint`} className="text-sm text-muted-foreground">
          {hint}
        </p>
      )}
    </div>
  );
}

export const Status = ({ of: [label, tone] }: { of: [string, Tone] }) => <Badge tone={tone}>{label}</Badge>;

export const ErrorNote = ({ error }: { error: string | null | undefined }) =>
  error ? <Alert tone="bad">{error}</Alert> : null;

export const Loading = () => (
  <p role="status" className="text-muted-foreground">
    Loading…
  </p>
);

export function Facts({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5">
      {rows.map(([name, value]) => (
        <div key={name} className="contents">
          <dt className="text-muted-foreground">{name}</dt>
          <dd className="font-semibold">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
