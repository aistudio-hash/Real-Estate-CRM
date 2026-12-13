import { BusinessDetail } from '@/screens';
import { staticParams } from '@/lib/staticParams';

export const generateStaticParams = staticParams.business;

export default function Page() {
  return <BusinessDetail />;
}
