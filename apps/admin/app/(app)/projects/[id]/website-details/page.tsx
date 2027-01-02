import { WebsiteDetails } from '@/screens';
import { staticParams } from '@/lib/staticParams';

export const generateStaticParams = staticParams.project;

export default function Page() {
  return <WebsiteDetails />;
}
