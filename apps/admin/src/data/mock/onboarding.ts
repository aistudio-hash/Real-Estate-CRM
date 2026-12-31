import { emptyAnswers, type OnboardingAnswers } from '@fms/shared/onboarding';
import type { OnboardingForm } from '../types';

const put = (a: OnboardingAnswers, prefix: string, o: OnboardingAnswers['v']) => { for (const k in o) a.v[prefix + k] = o[k]!; };
const photo = (n: number, name: string) => ({ f: `${String(n).padStart(36, '0')}.jpg`, n: name });

/** Three made-up clients for the demo: one sent and ready to approve, one with most answers in, one just started. */
export function seedOnboarding(): OnboardingForm[] {
  const a = emptyAnswers(), b = emptyAnswers();
  put(a, 'biz.', { name: 'Sahyadri Developers', legal: 'Sahyadri Developers Pvt. Ltd.', type: 'Builder', phone: '9000000001', addr: 'Office 402, Sector 12, Kharghar', city: 'Navi Mumbai', owner: 'Kiran Rao', omob: '9000000002', omail: 'kiran@example.com', dc: 'Meera Patel', dcm: '9000000003', dce: 'meera@example.com', open: '10:00', close: '19:00', off: ['Tue'], lang: ['Hindi', 'English', 'Marathi'] });
  a.ids['team.p'] = [1, 2];
  put(a, 'team.p.1.', { n: 'Kiran Rao', m: '9000000002', e: 'kiran@example.com', r: 'Admin', pr: 'All projects' });
  put(a, 'team.p.2.', { n: 'Rohan Deshmukh', m: '9000000004', r: 'Executive', pr: 'Sample Heights' });
  a.ids['proj.p'] = [1]; a.ids['proj.p.1.ft'] = [1, 2]; a.later['proj.p.1.rera'] = true;
  put(a, 'proj.p.1.', { kind: 'Builder project', n: 'Sample Heights', area: 'Kharghar', city: 'Navi Mumbai', pin: '410210', st: 'Under construction', pos: '2028-12', am: 'Pool, gym, covered parking', ph: [photo(1, 'front-view.jpg'), photo(2, 'lobby.jpg')] });
  put(a, 'proj.p.1.ft.1.', { t: '2 BHK', a: '720', s: '₹98 L' }); put(a, 'proj.p.1.ft.2.', { t: '3 BHK', a: '1010' });
  put(a, 'web.', { best: 'Close to the station\nLarge balconies\nHill view' });
  put(a, 'src.s.', { 's0.u': 'Yes', 's0.n': '120', 's0.i': 'Not sure', 's1.u': 'No', 's2.u': 'Yes', 's3.u': 'Yes', 's4.u': 'No' });
  put(a, 'msg.', { wa: '9000000001', api: 'No' }); put(a, 'sell.', { share: 'In turns', max: '40' });
  put(b, 'biz.', { name: 'Seaside Resale Homes', type: 'Resale broker', owner: 'Imran Shaikh', omob: '9000000005' });
  b.ids['proj.p'] = [1]; put(b, 'proj.p.1.', { kind: 'Resale property', n: '3 BHK, Seawoods' });
  const c = emptyAnswers();
  put(c, 'biz.', { name: 'Godavari Homes', legal: 'Godavari Homes LLP', type: 'Builder', phone: '9000000011', addr: '12 College Road', city: 'Nashik', owner: 'Anita Borse', omob: '9000000011', omail: 'anita@example.com', dc: 'Nikhil Jadhav', dcm: '9000000012', dce: 'nikhil@example.com', open: '10:00', close: '19:00', off: ['Mon'], lang: ['Marathi', 'Hindi'] });
  c.ids['team.p'] = [1, 2];
  put(c, 'team.p.1.', { n: 'Anita Borse', m: '9000000011', e: 'anita@example.com', r: 'Admin' }); put(c, 'team.p.2.', { n: 'Nikhil Jadhav', m: '9000000012', e: 'nikhil@example.com', r: 'Manager' });
  c.ids['proj.p'] = [1]; c.ids['proj.p.1.ft'] = [1]; for (const k of ['rera', 'ps']) c.later[`proj.p.1.${k}`] = true;
  put(c, 'proj.p.1.', { kind: 'Builder project', n: 'Godavari Greens', area: 'Gangapur Road', city: 'Nashik', pin: '422013', st: 'Under construction', ph: [photo(3, 'front.jpg')], 'ft.1.t': '2 BHK', 'ft.1.a': '690', 'ft.1.s': '₹62 L' });
  put(c, 'web.', { col: 'Dark green, like our brochure', best: 'River view\nQuiet road\nReady gym' });
  put(c, 'src.s.', { 's0.u': 'Yes', 's1.u': 'No', 's2.u': 'Yes' });
  put(c, 'msg.', { wa: '9000000011', api: 'No', em: 'sales@example.com' }); put(c, 'ai.', { on: 'No' });
  put(c, 'sell.', { share: 'In turns', days: ['Sat', 'Sun'], vf: '10:00', vt: '17:00', 'site.1.w': 'Nikhil Jadhav', 'site.1.a': 'Near the water tank, Gangapur Road' });
  put(c, 'ok.', { who: 'Anita Borse', start: '2027-01-11', day1: 'Leads from 99acres reach the team', sign: 'Anita Borse', date: '2026-12-30' });
  return [
    { id: 'of3', code: 'c'.repeat(32), answers: c, sentAt: '2026-12-30T11:20:00Z', businessId: null, approved: false, updatedAt: '2026-12-30T11:20:00Z' },
    { id: 'of1', code: 'a'.repeat(32), answers: a, sentAt: null, businessId: null, approved: false, updatedAt: '2026-12-11T10:05:00Z' },
    { id: 'of2', code: 'b'.repeat(32), answers: b, sentAt: null, businessId: null, approved: false, updatedAt: '2026-12-10T06:30:00Z' },
  ];
}
