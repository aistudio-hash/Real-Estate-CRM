import { execSync } from 'node:child_process';
import type { TestProject } from 'vitest/node';

/** Reads the local stack's URL and keys once, unless the environment already provides them (CI). */
export default function setup(project: TestProject) {
  let url = process.env.SUPABASE_URL, anon = process.env.SUPABASE_ANON_KEY, service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) {
    const s = JSON.parse(execSync('npx supabase status -o json', { cwd: '../..', stdio: ['ignore', 'pipe', 'ignore'] }).toString());
    url = s.API_URL; anon = s.ANON_KEY; service = s.SERVICE_ROLE_KEY;
  }
  if (!/^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(url!)) throw new Error(`Integration tests only run against a local stack, not ${url}`);
  project.provide('supabase', { url: url!, anon: anon!, service: service! });
}

declare module 'vitest' {
  export interface ProvidedContext { supabase: { url: string; anon: string; service: string } }
}
