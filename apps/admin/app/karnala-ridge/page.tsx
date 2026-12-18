import type { Metadata } from 'next';
import { KarnalaLandingPage } from '@/views/landing/KarnalaLandingPage';

// Public: outside the signed-in app. The page's form creates a lead in the CRM.
export const metadata: Metadata = {
  title: 'Karnala Ridge Villas · 4 and 5 BHK villas with private pools near Panvel',
  description: 'Twenty-four 4 and 5 BHK villas with private pools at the foot of Karnala, near Panvel. From ₹3.4 Cr. Possession March 2028.',
};

export default function Page() {
  return <KarnalaLandingPage />;
}
