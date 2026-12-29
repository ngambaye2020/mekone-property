import type { IncomeResult, ScreeningResult } from '@mekone/domain';
import { recordDecision, runIncomeCheck, runScreening } from '../services/applications.ts';
import { awsDeps } from './aws-deps.ts';

/** What the state machine passes on when a vendor still fails after its retries. */
interface Unavailable {
  unavailable: true;
}

const orNull = <T extends object>(result: T | Unavailable): T | null => ('unavailable' in result ? null : result);

export type WorkflowEvent =
  | { step: 'screening' | 'income'; applicationId: string }
  | { step: 'decide'; applicationId: string; results: [ScreeningResult | Unavailable, IncomeResult | Unavailable] };

/** Called by the Step Functions state machine in infra/terraform/app/workflow.tf. */
export const handler = async (event: WorkflowEvent) => {
  const deps = await awsDeps();
  switch (event.step) {
    case 'screening':
      return runScreening(deps, event.applicationId);
    case 'income':
      return runIncomeCheck(deps, event.applicationId);
    case 'decide': {
      const [screening, income] = event.results;
      return recordDecision(deps, event.applicationId, {
        screening: orNull(screening),
        income: orNull(income),
      });
    }
  }
};
