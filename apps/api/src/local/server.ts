import { createServer as createHttpServer, type IncomingMessage } from 'node:http';
import type { Actor } from '../deps.ts';
import { createServer, handleGraphql } from '../graphql/server.ts';
import { runDaily, runHourly } from '../services/jobs.ts';
import { localDeps, seed } from './deps.ts';

/**
 * Local development only. It listens on this computer alone and trusts the x-dev-user header.
 * Data lives in memory and resets when the server restarts.
 */
const port = Number(process.env.PORT ?? 4000);
const deps = localDeps(process.env.SITE_URL ? { siteUrl: process.env.SITE_URL } : {});
await seed(deps);
const apollo = createServer({ introspection: true });
await apollo.start();

async function readBody(req: IncomingMessage): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > 12 * 1024 * 1024) throw new Error('Body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

function devActor(header: string | string[] | undefined): Actor | null {
  if (typeof header !== 'string') return null;
  const { email, name, isManager } = JSON.parse(decodeURIComponent(header)) as Actor;
  return { email: email.toLowerCase(), name, isManager };
}

createHttpServer(async (req, res) => {
  try {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const file = url.pathname.startsWith('/local-files/') ? decodeURIComponent(url.pathname.slice(13)) : null;
    if (url.pathname === '/graphql') {
      const headers = Object.fromEntries(
        Object.entries(req.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v]),
      );
      const out = await handleGraphql(
        apollo,
        { method: req.method ?? 'POST', search: url.search, headers, body: (await readBody(req)).toString('utf8') },
        { deps, actor: devActor(req.headers['x-dev-user']), ip: req.socket.remoteAddress ?? null },
      );
      res.writeHead(out.status, out.headers).end(out.body);
    } else if (file && req.method === 'PUT') {
      await deps.files.put(file, await readBody(req), req.headers['content-type'] ?? 'application/octet-stream');
      res.writeHead(200).end();
    } else if (file) {
      const found = deps.files.files.get(file);
      if (found) res.writeHead(200, { 'content-type': found.contentType }).end(found.body);
      else res.writeHead(404).end();
    } else if (url.pathname === '/local/clock' && req.method === 'POST') {
      // Jump to a date and run the scheduled jobs, e.g. curl -X POST 'localhost:4000/local/clock?date=2027-02-01'
      const date = new Date(`${url.searchParams.get('date')}T17:00:00Z`);
      if (Number.isNaN(date.getTime())) return void res.writeHead(400).end('Use ?date=YYYY-MM-DD\n');
      deps.setNow(date);
      await runHourly(deps);
      await runDaily(deps);
      res.writeHead(200).end(`The local clock is now ${date.toISOString()} and the jobs have run.\n`);
    } else res.writeHead(404).end();
  } catch (error) {
    console.error(error);
    res.writeHead(500).end();
  }
}).listen(port, '127.0.0.1', () => console.log(`Local API: http://localhost:${port}/graphql`));
