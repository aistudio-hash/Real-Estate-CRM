import type { Metadata } from 'next';
import { AltairLandingPage } from '@/views/landing/AltairLandingPage';

// Public: outside the signed-in app. The page's form creates a lead in the CRM.
export const metadata: Metadata = {
  title: 'Altair Sky Residences · Sky residences and duplex penthouses, Palm Beach Road, Vashi',
  description: 'Twenty full-floor sky residences and duplex penthouses on Palm Beach Road, Vashi, Navi Mumbai. From ₹6.8 Cr. Possession December 2029.',
};

export default function Page() {
  return <AltairLandingPage />;
}
