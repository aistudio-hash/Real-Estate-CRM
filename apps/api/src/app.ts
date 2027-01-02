import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { requestId } from 'hono/request-id';
import { secureHeaders } from 'hono/secure-headers';
import type { Env } from './env';
import { fail, ok } from './http/envelope';
import { ApiError } from './http/errors';
import { accessLog, ipRateLimit } from './http/middleware';
import { authenticate, type Caller } from './auth/authenticate';
import { registerRoutes } from './routes';
import { captureController } from './capture/controller';
import { callingController } from './calling/controller';
import { bookingController } from './booking/controller';
import { clientOnboardingController } from './onboarding/controller';
import { controlController } from './control/controller';

export type AppEnv = { Bindings: Env; Variables: { requestId: string; caller: Caller } };

export function createApp() {
  const app = new Hono<AppEnv>();

  app.use('*', requestId());
  app.use('*', accessLog);
  app.use('*', secureHeaders());
  app.use('*', async (c, next) => { await next(); c.header('Cache-Control', 'no-store'); });
  app.use('*', (c, next) => {
    const allowed = c.env.API_ALLOWED_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
    return cors({ origin: (origin) => (allowed.includes(origin) ? origin : null), credentials: false })(c, next);
  });
  app.use('*', bodyLimit({ maxSize: 1024 * 1024, onError: (c) => fail(c, new ApiError(413, 'PAYLOAD_TOO_LARGE', 'The request is too large')) }));
  app.use('*', ipRateLimit());

  app.get('/api/v1/health', (c) => ok(c, { status: 'ok', version: '0.1.0' }));

  // Lead capture is called by portals and ads, not people: no session, its own secret, a tighter limit. Before authenticate.
  app.post('/api/v1/capture/:id', ipRateLimit(120), captureController.capture);
  app.put('/api/v1/capture/:id/website', ipRateLimit(30), captureController.website);
  // A project landing page's form: public, no secret (the business must have a 3D website source), a tight limit.
  app.post('/api/v1/landing/:projectId', ipRateLimit(5), captureController.landing);
  // Bolify's end-of-call report: same idea, its own secret per business.
  app.post('/api/v1/hooks/bolify/:id', ipRateLimit(120), callingController.report);
  app.get('/api/v1/hooks/whatsapp/:id/:secret', ipRateLimit(120), callingController.whatsappVerify);
  app.post('/api/v1/hooks/whatsapp/:id/:secret', ipRateLimit(600), callingController.whatsappEvent);
  // The panel chatbot's calls (free times, book, chat result), under the same secret address.
  app.post('/api/v1/hooks/whatsapp/:id/:secret/slots', ipRateLimit(600), bookingController.whatsappSlots);
  app.post('/api/v1/hooks/whatsapp/:id/:secret/book', ipRateLimit(600), bookingController.whatsappBook);
  app.post('/api/v1/hooks/whatsapp/:id/:secret/result', ipRateLimit(600), bookingController.whatsappResult);
  // A landing page's visit form and chat window: free times, then a booking (tight limit, as the enquiry form).
  app.get('/api/v1/landing/:projectId/slots', ipRateLimit(60), bookingController.landingSlots);
  app.post('/api/v1/landing/:projectId/book', ipRateLimit(5), bookingController.landingBook);
  // The personal "Book a visit" link of a message: the code in the body is what lets them in.
  app.post('/api/v1/visit/open', ipRateLimit(60), bookingController.openVisitLink);
  app.post('/api/v1/visit/book', ipRateLimit(5), bookingController.bookVisitLink);
  app.post('/api/v1/visit/move', ipRateLimit(5), bookingController.moveVisitLink);
  // The client onboarding form: one open link, each form behind its own code. It saves while the client types.
  app.post('/api/v1/onboarding/open', ipRateLimit(30), clientOnboardingController.open);
  app.post('/api/v1/onboarding/save', ipRateLimit(60), clientOnboardingController.save);
  app.post('/api/v1/onboarding/file', ipRateLimit(60), clientOnboardingController.addFile);

  // A client's sign-in page shows its own name and logo before anybody has signed in.
  app.get('/api/v1/brand/:link', ipRateLimit(30), controlController.brandByLink);

  app.use('/api/v1/*', authenticate);
  registerRoutes(app);

  app.notFound((c) => fail(c, new ApiError(404, 'NOT_FOUND', 'Not found')));
  app.onError((err, c) => {
    if (err instanceof ApiError) return fail(c, err);
    // 22P05: a character Postgres cannot store (some copied texts carry a zero character). The person can take it out.
    if (/\b22P05\b/.test(`${(err as { code?: string }).code} ${err.message}`))
      return fail(c, new ApiError(422, 'INVALID', 'This text has a character that cannot be saved. Remove it and try again.'));
    console.error(JSON.stringify({ level: 'error', requestId: c.get('requestId'), message: err.message, stack: err.stack }));
    return fail(c, new ApiError(500, 'INTERNAL', 'Something went wrong'));
  });
  return app;
}
