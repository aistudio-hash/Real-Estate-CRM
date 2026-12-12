// Builds the live app for Vercel (Build Output API): the admin screens in real-data mode plus the API as one
// Node.js function in Mumbai. Usage: VITE_SUPABASE_URL=... VITE_SUPABASE_ANON_KEY=... node scripts/build-vercel.mjs
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { build } from 'esbuild';

for (const name of ['VITE_SUPABASE_URL', 'VITE_SUPABASE_ANON_KEY']) {
  if (!process.env[name]) throw new Error(`${name} is not set`);
}

const out = '.vercel/output';
rmSync(out, { recursive: true, force: true });

execFileSync('npx', ['vite', 'build', '--outDir', `../../${out}/static`, '--emptyOutDir'], {
  cwd: 'apps/admin',
  stdio: 'inherit',
  env: { ...process.env, VITE_DATA: 'api', VITE_API_URL: '/api/v1' },
});

const fn = `${out}/functions/api.func`;
mkdirSync(fn, { recursive: true });
await build({
  entryPoints: ['apps/api/src/vercel.ts'],
  outfile: `${fn}/index.mjs`,
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  // Some bundled packages still call require(); give them one inside an ES module.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
writeFileSync(
  `${fn}/.vc-config.json`,
  JSON.stringify({ runtime: 'nodejs22.x', handler: 'index.mjs', launcherType: 'Nodejs', regions: ['bom1'] }, null, 2),
);

writeFileSync(
  `${out}/config.json`,
  JSON.stringify(
    {
      version: 3,
      routes: [
        { src: '^/api/(.*)$', dest: '/api' },
        { handle: 'filesystem' },
        { src: '^/(.*)$', dest: '/index.html' },
      ],
    },
    null,
    2,
  ),
);
console.log(`Built ${out}`);
