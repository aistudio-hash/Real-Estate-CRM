import { CallDetail } from '@/screens';
import { staticParams } from '@/lib/staticParams';

export const generateStaticParams = staticParams.call;

export default function Page() {
  return <CallDetail />;
}
