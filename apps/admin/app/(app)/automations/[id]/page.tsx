import { AutomationStudio } from '@/screens';
import { staticParams } from '@/lib/staticParams';

export const generateStaticParams = staticParams.automation;

export default function Page() {
  return <AutomationStudio />;
}
