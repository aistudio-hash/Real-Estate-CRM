import type { Metadata } from 'next';
import { HorizonLandingPage } from '@/views/landing/HorizonLandingPage';

// Public: outside the signed-in app. The page's form creates a lead in the CRM.
export const metadata: Metadata = {
  title: 'Kharghar Horizon Residency · 1, 2 and 3 BHK in Sector 35, Kharghar',
  description: 'Pre-launch 1, 2 and 3 BHK homes facing the Kharghar hills in Sector 35, Kharghar, Navi Mumbai. MahaRERA P52000048291. Possession December 2028.',
};

export default function Page() {
  return <HorizonLandingPage />;
}
