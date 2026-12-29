type Fields = Record<string, string | number | boolean | null | undefined>;

/** One JSON object per line, for CloudWatch Logs Insights. Never pass PINs, tokens or whole records. */
function write(level: 'info' | 'warn' | 'error', message: string, fields: Fields = {}) {
  console[level](JSON.stringify({ level, message, stage: process.env.STAGE ?? 'local', ...fields }));
}

export const log = {
  info: (message: string, fields?: Fields) => write('info', message, fields),
  warn: (message: string, fields?: Fields) => write('warn', message, fields),
  error: (message: string, error: unknown, fields?: Fields) =>
    write('error', message, {
      ...fields,
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
    }),
};

/** A CloudWatch metric written through the log (embedded metric format), so it needs no API call. */
export function metric(name: string, value = 1) {
  const Stage = process.env.STAGE ?? 'local';
  if (Stage === 'local') return;
  console.log(
    JSON.stringify({
      _aws: {
        Timestamp: Date.now(),
        CloudWatchMetrics: [
          { Namespace: 'MekoneProperty', Dimensions: [['Stage']], Metrics: [{ Name: name, Unit: 'Count' }] },
        ],
      },
      Stage,
      [name]: value,
    }),
  );
}
