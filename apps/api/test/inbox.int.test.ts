import { afterAll, describe, expect, it } from 'vitest';
import { admin, call, cleanLeads, IDS, leadInput } from './support/local';

afterAll(cleanLeads);

describe('inbox: every WhatsApp and e-mail line the caller may see', () => {
  it('lists sent WhatsApp, sent e-mail and WhatsApp replies, newest first, with the lead name; never another business’s', async () => {
    const lead = (await call('exec1.a', 'POST', '/leads', leadInput({ customerName: 'Test Inbox', ownerId: IDS.exec1A }))).json.data;
    const line = (kind: string, title: string, body: string, at: string) =>
      ({ business_id: IDS.businessA, lead_id: lead.id, kind, actor_name: 'Automation', title, body, at });
    const { error } = await admin.from('timeline_events').insert([
      line('whatsapp', 'WhatsApp sent: Welcome', 'Hi there', '2026-12-17T10:01:00Z'),
      line('email', 'E-mail sent: Welcome', 'Welcome mail', '2026-12-17T10:02:00Z'),
      line('whatsapp', 'Replied on WhatsApp', 'Saturday works', '2026-12-17T10:03:00Z'),
      line('note', 'A note', 'not a message', '2026-12-17T10:04:00Z'),
    ]);
    expect(error).toBeNull();

    const r = await call('exec1.a', 'GET', '/inbox');
    expect(r.status).toBe(200);
    const mine = (r.json.data as { leadId: string }[]).filter((l) => l.leadId === lead.id);
    expect(mine).toEqual([
      expect.objectContaining({ customerName: 'Test Inbox', channel: 'whatsapp', body: 'Saturday works', inbound: true, at: expect.stringMatching(/^2026-12-17T10:03/) }),
      expect.objectContaining({ channel: 'email', title: 'E-mail sent: Welcome', inbound: false }),
      expect.objectContaining({ channel: 'whatsapp', title: 'WhatsApp sent: Welcome', inbound: false }),
    ]);

    const other = await call('exec.b', 'GET', '/inbox');
    expect(other.status).toBe(200);
    expect((other.json.data as { leadId: string }[]).some((l) => l.leadId === lead.id)).toBe(false);
  });
});

describe('notifications: the caller’s own newest events', () => {
  it('lists them for a signed-in person', async () => {
    const lead = (await call('exec1.a', 'POST', '/leads', leadInput({ customerName: 'Test Bell', phone: '9820011771', ownerId: IDS.exec1A }))).json.data;
    const { error } = await admin.from('timeline_events').insert({ business_id: IDS.businessA, lead_id: lead.id, kind: 'whatsapp', actor_name: 'Automation', title: 'Replied on WhatsApp', body: 'Yes', at: new Date().toISOString() });
    expect(error).toBeNull();
    const r = await call('exec1.a', 'GET', '/notifications');
    expect(r.status).toBe(200);
    expect(JSON.stringify(r.json.data)).toContain('Test Bell');
    expect(r.json.data.every((n: { link?: string }) => !n.link)).toBe(true); // a salesperson hears nothing about requests
  });
});
