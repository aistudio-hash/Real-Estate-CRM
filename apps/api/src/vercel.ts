import { getRequestListener } from '@hono/node-server';
import { createApp } from './app';
import type { Env } from './env';

// Vercel runs this as a Node.js function; settings come from the project's environment variables.
declare const process: { env: Record<string, string | undefined> };

const app = createApp();

export default getRequestListener((request) => app.fetch(request, process.env as unknown as Env));
