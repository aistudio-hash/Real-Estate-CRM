import { Inbox } from '@/screens';
import { staticParams } from '@/lib/staticParams';

export const generateStaticParams = staticParams.thread;

export default function Page() {
  return <Inbox />;
}
