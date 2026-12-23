import { SearchX } from 'lucide-react';
import { Link } from '@/lib/router';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { buttonVariants } from '@/components/ui/button';

export const NotFoundPage = () => (
  <Card>
    <EmptyState icon={<SearchX />} title="Page not found" body="The address may be wrong, or the page was moved."
      action={<Link to="/" className={buttonVariants({ variant: 'secondary' })}>Back to Home</Link>} />
  </Card>
);
