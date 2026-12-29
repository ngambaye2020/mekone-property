import type { ComponentProps } from 'react';
import { cn } from '@/lib/utils';

export function Alert({ tone = 'info', className, ...props }: ComponentProps<'div'> & { tone?: 'info' | 'bad' }) {
  const look = tone === 'bad' ? 'border-brick bg-brick-light' : 'border-primary bg-glass-light';
  return (
    <div
      data-slot="alert"
      role={tone === 'bad' ? 'alert' : 'status'}
      className={cn('border-l-4 px-4 py-3', look, className)}
      {...props}
    />
  );
}
