import type { Metadata } from 'next';
import { SaffronLandingPage } from '@/views/landing/SaffronLandingPage';

// Public: outside the signed-in app. The page's form creates a lead in the CRM.
export const metadata: Metadata = {
  title: 'Saffron Square · 1, 2 and 3 BHK in Sector 19, Ulwe',
  description: '1, 2 and 3 BHK homes round a two-acre garden in Sector 19, Ulwe, Navi Mumbai, twelve minutes from the new airport. Possession June 2029.',
};

export default function Page() {
  return <SaffronLandingPage />;
}
