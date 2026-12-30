import { emptyAnswers, type OnboardingAnswers } from '@fms/shared/onboarding';
import type { OnboardingForm } from '../types';

const put = (a: OnboardingAnswers, prefix: string, o: OnboardingAnswers['v']) => { for (const k in o) a.v[prefix + k] = o[k]!; };
const photo = (n: number, name: string) => ({ f: `${String(n).padStart(36, '0')}.jpg`, n: name });

/** Two made-up clients for the demo: one with most answers in, one just started. */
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
  return [
    { id: 'of1', code: 'a'.repeat(32), answers: a, sentAt: null, businessId: null, approved: false, updatedAt: '2026-12-11T10:05:00Z' },
    { id: 'of2', code: 'b'.repeat(32), answers: b, sentAt: null, businessId: null, approved: false, updatedAt: '2026-12-10T06:30:00Z' },
  ];
}
