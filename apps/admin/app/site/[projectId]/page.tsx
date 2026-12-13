import { PublicSite } from '@/screens';
import { staticParams } from '@/lib/staticParams';

export const generateStaticParams = staticParams.site;

export default function Page() {
  return <PublicSite />;
}
