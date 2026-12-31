import { describe, expect, it } from 'vitest';
import { assistantAnswer, draftCopy } from './website';
import { visitConversion, visitsFor } from './visits';
import { createMockRepositories } from './repositories';
import { enquirySchema } from './schemas';
import type { Lead, SiteVisit } from './types';

describe('website studio and assistant', async () => {
  const repo = createMockRepositories({ latency: 0 });
  const p = (await repo.projects.getDetailed('p1'))!;

  it('drafts copy only from the project record', () => {
    const d = draftCopy(p, 'Investor');
    expect(d.headline).toContain(p.name);
    expect(d.tagline).toContain(p.reraId);
  });

  it('answers prices per BHK and hands unknown questions to a person', () => {
    expect(assistantAnswer('What is the price of 3 BHK?', p).text).toMatch(/3 BHK: .* from ₹/);
    expect(assistantAnswer('Is there a 5 BHK?', p).text).toContain('no 5 BHK');
    expect(assistantAnswer('Do you allow pets?', p).text).toContain('sales team');
    expect(assistantAnswer('Can I get a home loan?', p).text).toContain('sales team');
    expect(assistantAnswer('When can I visit the site?', p).suggestVisit).toBe(true);
    expect(assistantAnswer('What is the price today?', p).text).toContain('from ₹');
    expect(assistantAnswer('When is possession?', p).text).toContain('Possession');
    expect(assistantAnswer('What is the price?', { ...p, unitTypes: [] }).text).toContain('price sheet');
  });

  it.each(['whats ur name', 'What’s your name?', 'Are you a real person?', 'hi', 'how are you?', 'thanks!', 'what can you do?'])('answers "%s" itself, without the sales team', (q) => {
    const a = assistantAnswer(q, p);
    expect(a.askTeam).toBeUndefined();
    expect(a.text).not.toMatch(/sales team|don’t know/);
  });

  it('offers the team for questions the project record can’t answer, also after a greeting', () => {
    for (const q of ['Hi, do you allow pets?', 'Can I talk to someone?', 'Can I get a home loan?']) expect(assistantAnswer(q, p).askTeam).toBe(true);
    expect(assistantAnswer('Is it RERA registered?', p).text).toContain(p.reraId);
  });

  it('needs the banner and enquiry form to publish', async () => {
    await repo.websites.generate('p2', 'Family');
    await expect(repo.websites.save('p2', { tone: 'Family', headline: 'Homes at Seawoods Crest', tagline: '', sections: ['hero'], languages: ['English'] })).rejects.toThrow(/enquiry form/);
    expect((await repo.websites.publish('p2')).status).toBe('published');
    expect((await repo.projects.getDetailed('p2'))!.websiteStatus).toBe('published');
  });
});

describe('site visits', () => {
  const now = new Date('2026-12-12T06:00:00Z');
  const v = (id: string, at: string, status: SiteVisit['status'], leadId = 'L1'): SiteVisit => ({ id, leadId, projectId: 'p1', at, ownerId: null, status, bookedVia: 'Executive' });
  const visits = [v('a', '2026-12-12T10:00:00Z', 'scheduled'), v('b', '2026-12-14T05:00:00Z', 'confirmed'), v('c', '2026-12-09T05:00:00Z', 'completed', 'L13'), v('d', '2026-12-08T05:00:00Z', 'completed', 'L6'), v('e', '2026-12-07T05:00:00Z', 'no_show')];

  it('groups by India date', () => {
    expect(visitsFor('today', visits, now).map((x) => x.id)).toEqual(['a']);
    expect(visitsFor('upcoming', visits, now).map((x) => x.id)).toEqual(['b']);
    expect(visitsFor('past', visits, now).map((x) => x.id)).toEqual(['c', 'd', 'e']);
  });

  it('counts bookings out of completed visits', () => {
    const leads = [{ id: 'L13', stage: 'booking' }, { id: 'L6', stage: 'negotiation' }] as Lead[];
    expect(visitConversion(visits, leads)).toEqual({ completed: 2, booked: 1, pct: 50, showRatePct: 67 });
  });

  it('refuses a visit for a "Not a fit" lead and a second open visit', async () => {
    const repo = createMockRepositories({ latency: 0 });
    const date = new Date(Date.now() + 2 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    await expect(repo.siteVisits.schedule({ leadId: 'L10', projectId: 'p1', date, time: '11:00' })).rejects.toThrow(/Not a fit/);
    await expect(repo.siteVisits.schedule({ leadId: 'L3', projectId: 'p1', date, time: '11:00' })).rejects.toThrow(/already has a visit/);
    await expect(repo.siteVisits.schedule({ leadId: 'L9', projectId: 'p2', date, time: '20:00' })).rejects.toThrow(/09:00 and 18:30/);
    await repo.siteVisits.schedule({ leadId: 'L9', projectId: 'p2', date, time: '11:00' });
    expect((await repo.leads.get('L9'))!.stage).toBe('site_visit');
  });

  it('refuses a third open visit in the same hour of a project, like the database', async () => {
    const repo = createMockRepositories({ latency: 0 });
    const date = new Date(Date.now() + 3 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    await repo.siteVisits.schedule({ leadId: 'L1', projectId: 'p2', date, time: '15:00' });
    await repo.siteVisits.schedule({ leadId: 'L6', projectId: 'p2', date, time: '15:30' });
    await expect(repo.siteVisits.schedule({ leadId: 'L5', projectId: 'p2', date, time: '15:45' })).rejects.toMatchObject({ field: 'time', message: expect.stringMatching(/already has 2 visits/) });
    await repo.siteVisits.schedule({ leadId: 'L5', projectId: 'p2', date, time: '16:00' });
  });

  it('turns a website enquiry into a lead and a visit', async () => {
    const repo = createMockRepositories({ latency: 0 });
    const date = new Date(Date.now() + 2 * 864e5).toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    expect(enquirySchema.safeParse({ name: 'A B', phone: '98765 43210', configuration: '2 BHK', wantsVisit: true, consent: true }).success).toBe(false);
    const { lead, visit } = await repo.publicSite.enquire('p1', { name: 'Test Buyer', phone: '98765 43210', configuration: '2 BHK', wantsVisit: true, visitDate: date, visitTime: '11:00', consent: true });
    expect(lead.source).toBe('3D website');
    expect(visit?.bookedVia).toBe('3D website');
    expect((await repo.leads.get(lead.id))!.stage).toBe('site_visit');
  });
});
