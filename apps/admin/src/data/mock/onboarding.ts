import { emptyAnswers, type OnboardingAnswers } from '@fms/shared/onboarding';
import type { OnboardingForm } from '../types';

const put = (a: OnboardingAnswers, prefix: string, o: OnboardingAnswers['v']) => { for (const k in o) a.v[prefix + k] = o[k]!; };
const photo = (n: number, name: string) => ({ f: `${String(n).padStart(36, '0')}.jpg`, n: name });

/** Two made-up clients for the demo: one with most answers in, one just started. */
export function seedOnboarding(): OnboardingForm[] {
  const a = emptyAnswers(), b = emptyAnswers();
  put(a, 'biz.', { name: 'Sahyadri Developers', city: 'Navi Mumbai', type: 'Builder', owner: 'Kiran Rao', omob: '9000000002', omail: 'kiran@example.com', phone: '9000000001' });
  a.ids['proj.p'] = [1];
  put(a, 'proj.p.1.', { kind: 'Builder project', n: 'Sample Heights', area: 'Kharghar, Navi Mumbai', price: '2 BHK ₹98 L, 3 BHK ₹1.4 Cr', files: [photo(1, 'front-view.jpg'), photo(2, 'lobby.jpg')] });
  put(a, 'work.', { src: ['99acres', 'Housing.com', 'Facebook and Instagram ads'], share: 'In turns', team: 'Rohan Deshmukh, 9000000004, salesperson' }); a.later['work.wa'] = true;
  put(b, 'biz.', { name: 'Seaside Resale Homes', type: 'Resale broker', owner: 'Imran Shaikh', omob: '9000000005' });
  b.ids['proj.p'] = [1]; put(b, 'proj.p.1.', { kind: 'Resale property', n: '3 BHK, Seawoods' });
  return [
    { id: 'of1', code: 'a'.repeat(32), answers: a, sentAt: null, businessId: null, approved: false, updatedAt: '2026-12-11T10:05:00Z' },
    { id: 'of2', code: 'b'.repeat(32), answers: b, sentAt: null, businessId: null, approved: false, updatedAt: '2026-12-10T06:30:00Z' },
  ];
}
