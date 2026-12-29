import { runDaily, runHourly } from '../services/jobs.ts';
import { awsDeps } from './aws-deps.ts';

/** Called by EventBridge Scheduler. */
export const handler = async (event: { job: 'hourly' | 'daily' }) => {
  const deps = await awsDeps();
  await (event.job === 'daily' ? runDaily(deps) : runHourly(deps));
};
