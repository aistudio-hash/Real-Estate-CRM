/** Demo WhatsApp and e-mail accounts, kept in memory. Nothing is sent, and a real key is refused: this site belongs to nobody in particular. */
import { connectionTestSchema, testContactsSchema, type Channel, type ClientMessaging } from '@fms/shared/messaging';
import type { AuditEvent, BusinessDetail, ID } from '../types';
import type { MessagingRepository } from '../repositories';

/** What the switched-off key boxes of the demo hold. */
export const DEMO_TOKEN = 'demo-token', DEMO_KEY = 're_demo_key_0';

interface Tools {
  businesses: BusinessDetail[];
  delay: <T>(value: T) => Promise<T>;
  fail: (message: string, field?: string) => Promise<never>;
  log: (action: string, target: string, severity?: AuditEvent['severity']) => void;
}
/** `live`: the switch in the sample client's Settings. */
export function createMockMessaging({ businesses, delay, fail, log, live }: Tools & { live: () => boolean }): MessagingRepository {
  const PANEL = 'https://panel.example.com/v1', none = { whatsapp: null, email: null };
  const kept: Record<ID, ClientMessaging> = {
    b1: { mode: 'simulated', testNumbers: ['+919820012345'], testEmails: ['test@amuwa.example'], panelUrl: PANEL, tests: { ...none },
      whatsapp: { via: 'panel', apiUrl: PANEL, phoneNumberId: '109876543210', language: 'en', keyEnd: '4821', lastNews: new Date(Date.now() - 3 * 36e5).toISOString() },
      email: { from: 'Sahyadri Developers <hello@sahyadri.demo>', replyTo: null, keyEnd: '77ab' } },
  };
  const of = (id: ID) => (kept[id] ??= { mode: 'simulated', testNumbers: [], testEmails: [], panelUrl: PANEL, whatsapp: null, email: null, tests: { ...none } });
  const nameOf = (id: ID) => businesses.find((b) => b.id === id)?.name ?? '';
  const REAL = 'This is the demo. Never put a real key here', path = () => `/api/v1/hooks/whatsapp/demo/${Math.random().toString(36).slice(2)}`;
  return {
    get: (id) => (nameOf(id) ? delay(structuredClone({ ...of(id), mode: id === 'b1' && live() ? 'live' as const : of(id).mode })) : fail('Business not found')),
    connectWhatsapp: (id, { token, ...i }) => {
      if (token !== DEMO_TOKEN) return fail(REAL, 'token');
      const m = of(id), first = !m.whatsapp;
      m.whatsapp = { ...i, via: 'panel', keyEnd: 'demo', lastNews: m.whatsapp?.lastNews ?? null }; m.tests.whatsapp = null;
      log('Connected WhatsApp', nameOf(id), 'warning');
      return delay({ replyPath: first ? path() : null });
    },
    newReplyAddress: (id) => { if (!of(id).whatsapp) return fail('Connect WhatsApp first'); log('Made a new WhatsApp reply address', nameOf(id), 'warning'); return delay({ replyPath: path() }); },
    connectEmail: (id, i) => {
      if (i.key !== DEMO_KEY) return fail(REAL, 'key');
      const m = of(id); m.email = { from: i.from, replyTo: i.replyTo || null, keyEnd: 'demo' }; m.tests.email = null;
      log('Connected e-mail', nameOf(id), 'warning');
      return delay(undefined);
    },
    disconnect: (id, channel) => { const m = of(id); m[channel] = null; m.tests[channel] = null; log(`Disconnected ${channel === 'email' ? 'e-mail' : 'WhatsApp'}`, nameOf(id), 'warning'); return delay(undefined); },
    saveTestContacts: (id, raw) => {
      const r = testContactsSchema.safeParse(raw);
      if (!r.success) return fail(r.error.issues[0].message, String(r.error.issues[0].path[0]));
      Object.assign(of(id), { testNumbers: r.data.numbers, testEmails: r.data.emails.map((e) => e.toLowerCase()) });
      return delay(undefined);
    },
    sendTest: (id, raw) => {
      const r = connectionTestSchema.safeParse(raw), m = of(id);
      if (!r.success) return fail(r.error.issues[0].message, 'to');
      const channel: Channel = r.data.channel;
      if (!m[channel]) return fail('Connect it first');
      if (!(channel === 'email' ? m.testEmails : m.testNumbers).includes(r.data.to)) return fail('Pick one of the saved test contacts', 'to');
      m.tests[channel] = { to: r.data.to, at: new Date().toISOString(), status: channel === 'email' ? 'accepted' : 'delivered', error: null };
      return delay(undefined);
    },
  };
}
