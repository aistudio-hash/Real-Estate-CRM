import type { Metadata } from 'next';
import { ClientSiteProject } from '@/screens';
import { CLIENT_SITES } from '@/data/clientSites';

export const generateStaticParams = () => CLIENT_SITES.flatMap((s) => s.pages.map((p) => ({ client: s.slug, project: p.slug })));
export async function generateMetadata({ params }: { params: Promise<{ client: string; project: string }> }): Promise<Metadata> {
  const { client, project } = await params, site = CLIENT_SITES.find((s) => s.slug === client), page = site?.pages.find((p) => p.slug === project);
  return { title: page ? `${page.line} | ${site!.name}` : 'Page not found', description: page?.about, robots: { index: false, follow: false } };
}

export default function Page() {
  return <ClientSiteProject />;
}
