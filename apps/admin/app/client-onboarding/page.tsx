import type { Metadata } from 'next';
import { OnboardingForm } from '@/views/onboarding/OnboardingForm';

// Public: one open link for every new client. Kept out of search engines, and the address is not passed on to other sites.
export const metadata: Metadata = { title: 'Client onboarding', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function Page() {
  return <OnboardingForm />;
}
