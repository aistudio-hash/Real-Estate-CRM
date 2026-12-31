/** The client's own admin panel: its people, its package and the way to every setting. Amuwa's control panel is a different place (/admin). */
import { ShieldAlert } from 'lucide-react';
import { renewalOf } from '@fms/shared/billing';
import { hereLink, siteOf } from '@/data/clientSites';
import { useClientPackage, useTeamOverview } from '@/data/queries';
import { todayIST } from '@/lib/format';
import { Link } from '@/lib/router';
import { amuwaAccess, useSession } from '@/store/session';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Avatar, EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { PackageFacts, RenewalPill, UsageBars } from '@/components/domain/PackageUsage';
import { RoleBadge, UserStatusPill } from '@/components/domain/PlatformPills';
import { useWorkspace } from '@/components/shell/useWorkspace';
import { placesUsed } from './TeamPage';

const TILES = [
  { to: '/sources', title: 'Lead sources', text: 'Property portals, ads and your website' },
  { to: '/settings', title: 'Settings', text: 'Company details, office hours and messages' },
  { to: '/system-health', title: 'System health', text: 'What is working and what needs you' },
];
const more = buttonVariants({ variant: 'secondary', size: 'sm' });

export function AdminPanelPage() {
  const { business } = useWorkspace();
  const admin = useSession((s) => s.session?.role === 'business_admin' || amuwaAccess(s) !== null);
  const team = useTeamOverview(), p = useClientPackage(business?.id).data, site = siteOf(business?.id);
  if (!admin) return <Card><EmptyState icon={<ShieldAlert />} title="This page is for your admin" body="Ask your admin if you need something from it." /></Card>;
  if (team.isError) return <ErrorState body={team.error.message} onRetry={() => team.refetch()} />;
  const t = team.data;
  return (
    <div className="fms-page">
      <PageHeader title="Admin panel" description="Your people, your package and your settings. Only admins see this page." />
      <div className="grid grid-cols-2 items-start gap-5 max-lg:grid-cols-1">
        <Card>
          <CardHeader title="Your people" description={t ? `${placesUsed(t)} of ${t.places} places used, you included` : undefined} action={<Link to="/team" className={more}>Manage team</Link>} />
          {!t ? <Skeleton className="m-5 h-40" /> : (
            <ul className="mt-3 divide-y divide-subtle border-t border-subtle">
              {t.members.map((m) => (
                <li key={m.id} className="flex flex-wrap items-center gap-3 px-5 py-3 max-sm:px-4">
                  <Avatar name={m.name} size="sm" />
                  <span className="min-w-0 flex-1 basis-44"><span className="block truncate text-sm font-semibold text-fg">{m.name}</span><span className="block truncate text-xs text-fg-muted">{m.email}</span></span>
                  <span className="flex flex-wrap gap-1.5"><RoleBadge role={m.role} /><UserStatusPill status={m.status} /></span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {p && (
          <Card>
            <CardHeader title={<span className="flex flex-wrap items-center gap-2">Your package<RenewalPill renewal={renewalOf(p.endsOn, todayIST())} /></span>} action={<Link to="/plan" className={more}>Plan & usage</Link>} />
            <CardBody className="flex flex-col gap-6"><PackageFacts p={p} /><UsageBars usage={p.usage} /></CardBody>
          </Card>
        )}
      </div>
      <ul className="grid grid-cols-4 gap-4 max-lg:grid-cols-2 max-sm:grid-cols-1">
        {[...TILES, ...(site ? [{ to: hereLink(site), title: 'Your website', text: 'What home buyers see' }] : [])].map((x) => (
          <li key={x.to}><Link to={x.to} className="block h-full rounded-lg border border-default bg-surface p-4 transition-colors transition-fms hover:border-accent">
            <span className="block text-sm font-semibold text-fg">{x.title}</span><span className="mt-1 block text-sm text-fg-secondary">{x.text}</span></Link></li>
        ))}
      </ul>
    </div>
  );
}
