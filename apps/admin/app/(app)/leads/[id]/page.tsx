import { Customer360 } from '@/screens';
import { staticParams } from '@/lib/staticParams';

export const generateStaticParams = staticParams.lead;

export default function Page() {
  return <Customer360 />;
}
