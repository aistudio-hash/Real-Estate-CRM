import type { Hono } from 'hono';
import type { AppEnv } from './app';
import { leadsController as leads } from './leads/controller';

/** Every signed-in endpoint, in one table. */
export function registerRoutes(app: Hono<AppEnv>) {
  app.get('/api/v1/leads', leads.list);
  app.post('/api/v1/leads', leads.create);
  app.get('/api/v1/leads/:id', leads.get);
  app.patch('/api/v1/leads/:id', leads.update);
}
