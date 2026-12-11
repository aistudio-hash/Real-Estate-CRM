import { Link } from 'react-router-dom';
import { Construction } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { buttonVariants } from '@/components/ui/button';

export const PlaceholderPage = ({ title, sprint }: { title: string; sprint: string }) => (
  <Card>
    <EmptyState icon={<Construction />} title={`${title} is designed in ${sprint}`} body="The shell, navigation and components are ready. This screen is scheduled in the sprint plan."
      action={<Link to="/" className={buttonVariants({ variant: 'secondary' })}>Back to Home</Link>} />
  </Card>
);
