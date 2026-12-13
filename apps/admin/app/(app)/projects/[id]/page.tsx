import { ProjectDetail } from '@/screens';
import { staticParams } from '@/lib/staticParams';

export const generateStaticParams = staticParams.project;

export default function Page() {
  return <ProjectDetail />;
}
