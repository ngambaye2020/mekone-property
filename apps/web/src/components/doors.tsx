import { STAGES } from '@/lib/labels';
import { cn } from '@/lib/utils';

/** The four stages as doors. The open one is where you are now. */
export function Doors({ current, className }: { current: number; className?: string }) {
  return (
    <ol className={cn('grid grid-cols-4 gap-3 sm:gap-5', className)} aria-label="Rental stages">
      {STAGES.map((stage, i) => {
        const state = i < current ? 'done' : i === current ? 'current' : 'closed';
        return (
          <li key={stage} aria-current={state === 'current' ? 'step' : undefined} className="flex flex-col">
            <div className="door" data-state={state} aria-hidden="true">
              <div className="door-leaf" />
            </div>
            <span
              className={cn(
                'border-t-4 border-steel pt-2 text-sm leading-tight sm:text-base',
                state === 'current' && 'font-bold',
              )}
            >
              {stage}
              {state === 'done' && <span className="sr-only"> (done)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
