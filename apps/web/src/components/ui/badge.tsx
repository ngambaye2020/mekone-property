import type { ComponentProps } from 'react';
import type { Tone } from '@/lib/labels';
import { cn } from '@/lib/utils';

const tones: Record<Tone, string> = {
  neutral: 'bg-secondary text-foreground',
  active: 'bg-glass-light text-[#143f5d]',
  good: 'bg-leaf-light text-[#1d4a33]',
  bad: 'bg-brick-light text-[#74301f]',
};

export function Badge({ tone = 'neutral', className, ...props }: ComponentProps<'span'> & { tone?: Tone }) {
  return (
    <span
      data-slot="badge"
      className={cn(
        'inline-block rounded-md px-2 py-0.5 text-sm font-semibold whitespace-nowrap',
        tones[tone],
        className,
      )}
      {...props}
    />
  );
}
