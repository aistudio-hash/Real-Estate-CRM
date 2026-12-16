import { PlugZap } from '@/components/ui/icons';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/feedback';
import { buttonVariants } from '@/components/ui/button';
import { Link } from '@/lib/router';
import { AREAS, type Area } from '@/data/connected';

/** Real-data mode, for an area with no real backend yet: says so plainly instead of showing demo records. */
export function NotConnected({ area, home = true }: { area: Area; home?: boolean }) {
  const { name, arrives } = AREAS[area];
  return (
    <Card>
      <EmptyState icon={<PlugZap />} title={`${name}: not connected yet`}
        body={`This arrives in ${arrives}. Nothing shown here is real business data until then, so it stays empty.`}
        action={!home ? undefined : area === 'platformSettings'
          ? <Link to="/admin" className={buttonVariants({ variant: 'secondary' })}>Go to the platform overview</Link>
          : <Link to="/leads" className={buttonVariants({ variant: 'secondary' })}>Go to Leads</Link>} />
    </Card>
  );
}
