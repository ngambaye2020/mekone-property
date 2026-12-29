import { rm } from 'node:fs/promises';
import { build } from 'esbuild';

const handlers = ['graphql', 'webhook', 'workflow', 'jobs'];

await rm('dist', { recursive: true, force: true });
await Promise.all(
  handlers.map((name) =>
    build({
      entryPoints: [`src/handlers/${name}.ts`],
      outfile: `dist/${name}/index.mjs`,
      bundle: true,
      platform: 'node',
      target: 'node24',
      format: 'esm',
      minify: true,
      sourcemap: false,
      legalComments: 'none',
      // Some bundled packages still call require().
      banner: { js: "import{createRequire as __cr}from'node:module';const require=__cr(import.meta.url);" },
    }),
  ),
);
console.log(`Built ${handlers.join(', ')}`);
