import type { Metadata } from 'next';
import { VisitPage } from '@/views/visit/VisitPage';

// Public: opened from a WhatsApp message or an e-mail. The address is personal, so it stays out of search engines and is not passed on to other sites.
export const metadata: Metadata = { title: 'Book a site visit', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default async function Page({ params }: { params: Promise<{ code: string }> }) {
  return <VisitPage code={(await params).code} />;
}
