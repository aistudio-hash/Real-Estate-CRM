import type { Metadata } from 'next';
import { ClientSiteHome } from '@/screens';
import { CLIENT_SITES } from '@/data/clientSites';

// Demo: a client's own website, inside this site for now. Kept out of search engines: the company is made up.
export const generateStaticParams = () => CLIENT_SITES.map((s) => ({ client: s.slug }));
export async function generateMetadata({ params }: { params: Promise<{ client: string }> }): Promise<Metadata> {
  const { client } = await params, site = CLIENT_SITES.find((s) => s.slug === client);
  return { title: site ? `${site.name}. ${site.headline}` : 'Page not found', description: site?.intro, robots: { index: false, follow: false } };
}

export default function Page() {
  return <ClientSiteHome />;
}
