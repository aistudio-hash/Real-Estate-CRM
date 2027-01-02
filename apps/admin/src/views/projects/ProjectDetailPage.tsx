import { Link, useParams } from '@/lib/router';
import { MapPin, Sparkles } from 'lucide-react';
import { CalendarCheck, Globe, House, KeyRound, UserPlus } from '@/components/ui/icons';
import { PHOTO_SOURCES } from '@fms/shared/website-details';
import { hereLink, siteOf } from '@/data/clientSites';
import { useProject, useWebsiteDetails } from '@/data/queries';
import { formatCount, formatINR } from '@/lib/format';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { MetricCard } from '@/components/ui/metric-card';
import { PageHeader } from '@/components/ui/page-header';
import { ProjectStatusPill } from '@/components/domain/PlatformPills';
import { ProjectCover } from './ProjectCover';
import { env } from '@/lib/env';
import { ProjectWebsiteLink } from './ProjectWebsiteLink';
import { WebsiteDetailsCard } from './WebsiteDetailsPage';
import { ProjectFiles } from './WebsiteFiles';
import { ProjectMedia } from './ProjectMedia';
import { ProjectChangeButton } from './ProjectChange';
import { Flats } from './Flats';
import { ResaleDetail } from './ResaleDetail';

// Real data: site visits and project websites arrive with later plans, so they say so instead of showing zero.
const real = env.data === 'api';

export function ProjectDetailPage() {
  const { id = '' } = useParams();
  const q = useProject(id);
  const main = useWebsiteDetails(id, !!q.data && q.data.kind !== 'resale').data?.files.find((f) => f.kind === 'main_photo');
  if (q.isPending) return <Skeleton className="h-96" />;
  if (q.isError) return <ErrorState body={q.error.message} onRetry={() => q.refetch()} />;
  const p = q.data;
  if (!p) return <Card><EmptyState title="Project not found" action={<Link to="/projects" className="text-sm font-semibold text-accent-subtle-fg">Back to projects</Link>} /></Card>;
  if (p.kind === 'resale') return <ResaleDetail p={p} />;
  const site = siteOf(p.businessId), ownPage = site?.pages.find((x) => x.projectId === p.id);
  const total = p.unitTypes.reduce((a, u) => a + u.total, 0);
  const available = p.unitTypes.reduce((a, u) => a + u.available, 0);

  return (
    <div className="fms-page">
      <PageHeader crumbs={[{ label: 'Projects', to: '/projects' }]} actions={<><ProjectChangeButton p={p} /><Link className={buttonVariants({variant: 'secondary'})} to={`/leads?project=${encodeURIComponent(p.id)}`}>View project leads</Link></>} title={<span className="flex flex-wrap items-center gap-3"><span>{p.name}</span><ProjectStatusPill status={p.status} /></span>}
        description={`${p.locality}, ${p.city} · RERA ${p.reraId} · possession ${p.possession}`} />
      <div className="fms-enter relative overflow-hidden rounded-lg border border-default">
        <ProjectCover projectId={p.id} photo={main && { url: main.url, note: main.source ? PHOTO_SOURCES[main.source] : 'Main photo' }} hue={p.hue} name={p.configurations.join(' · ')} className="h-52 max-sm:h-32" />
        <span className="absolute right-3 top-3 inline-flex items-center gap-1 rounded-full bg-black/75 px-2.5 py-1 text-xs text-white"><MapPin className="size-3.5" aria-hidden />{p.locality}, {p.city}</span>
      </div>
      <section className="metric-strip" aria-label="Project numbers">
        <MetricCard icon={<UserPlus />} tone="info" label="Leads" value={formatCount(p.leads)} />
        <MetricCard icon={<CalendarCheck />} tone="success" label="Site visits" value={real ? '—' : formatCount(p.siteVisits)} hint={real ? 'See Site visits' : undefined} />
        <MetricCard icon={<KeyRound />} tone="warning" ring={p.leads ? { value: (p.bookings / p.leads) * 100, label: "Bookings as a share of leads" } : undefined} label="Bookings" value={formatCount(p.bookings)} hint={p.leads ? `${((p.bookings / p.leads) * 100).toFixed(1)}% of leads` : undefined} />
        <MetricCard icon={<House />} ring={total ? { value: ((total - available) / total) * 100, label: "Units sold" } : undefined} label="Units available" value={`${formatCount(available)} / ${formatCount(total)}`} />
      </section>
      <Tabs defaultValue="flats">
        <TabsList aria-label="Project sections" className="max-sm:grid max-sm:w-full max-sm:grid-cols-2"><TabsTrigger value="flats">Flats & bookings</TabsTrigger><TabsTrigger value="inventory">Units & pricing</TabsTrigger><TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="media">Photos & papers</TabsTrigger><TabsTrigger value="website">Website</TabsTrigger></TabsList>
        <TabsContent value="flats" className="mt-4"><Flats projectId={p.id} projectName={p.name} /></TabsContent>
        <TabsContent value="inventory" className="mt-4 flex flex-col gap-4">
          <Card>
            <CardHeader title="Unit types" description={real ? 'Prices are starting prices.' : 'Prices are starting prices (all-inclusive estimates for the demo).'} />
            <CardBody className="overflow-x-auto pt-3" tabIndex={0} role="region" aria-label="Unit types table, scrolls horizontally">
              <table className="w-full min-w-[520px] text-sm">
                <caption className="sr-only">Unit types</caption>
                <thead><tr className="border-b border-default text-left text-xs text-fg-muted">{['Type', 'Carpet area', 'From', 'Units', 'Available'].map((h) => <th key={h} scope="col" className="py-2 pr-4 font-semibold">{h}</th>)}</tr></thead>
                <tbody>{p.unitTypes.map((u) => (
                  <tr key={u.id} className="border-b border-subtle last:border-0">
                    <th scope="row" className="py-3 pr-4 text-left font-semibold text-fg">{u.configuration}</th>
                    <td className="tabular py-3 pr-4 text-fg-secondary">{formatCount(u.carpetSqft)} sq ft</td>
                    <td className="tabular py-3 pr-4 text-fg-secondary">{formatINR(u.price)}</td>
                    <td className="tabular py-3 pr-4 text-fg-secondary">{u.total}</td>
                    <td className="py-3 pr-4"><span className="flex items-center gap-2"><span className="h-1.5 w-20 overflow-hidden rounded-full bg-sunken"><span className="block h-full rounded-full bg-accent" style={{ width: `${(u.available / u.total) * 100}%` }} /></span><span className="tabular text-fg-secondary">{u.available}</span></span></td>
                  </tr>
                ))}</tbody>
              </table>
            </CardBody>
          </Card>
          {p.towers.length > 0 && <Card><CardHeader title="Towers" /><CardBody className="pt-3"><ul className="grid grid-cols-3 gap-3 max-md:grid-cols-2 max-sm:grid-cols-1">{p.towers.map((t) => <li key={t.id} className="rounded-md border border-subtle p-3"><p className="font-semibold text-fg">{t.name}</p><p className="text-xs text-fg-muted">{t.floors} floors · {t.unitsPerFloor} homes per floor</p></li>)}</ul></CardBody></Card>}
        </TabsContent>
        <TabsContent value="overview" className="mt-4">
          <Card><CardBody className="flex flex-col gap-4">
            <p className="text-sm text-fg-secondary">{p.developerNote || 'No description yet.'}</p>
            <div><p className="text-xs font-semibold text-fg-muted">Amenities</p><div className="mt-2 flex flex-wrap gap-2">{p.amenities.length ? p.amenities.map((a) => <Badge key={a} tone="outline">{a}</Badge>) : <span className="text-sm text-fg-muted">None added</span>}</div></div>
            {p.unitTypes.length > 0 && <p className="text-sm text-fg-secondary">Carpet {formatCount(p.carpetSqft[0])}–{formatCount(p.carpetSqft[1])} sq ft · from {formatINR(p.startingPrice)}</p>}
          </CardBody></Card>
        </TabsContent>
        <TabsContent value="media" className="mt-4 flex flex-col gap-4"><ProjectFiles projectId={p.id} homes={p.configurations} /><ProjectMedia projectId={p.id} /></TabsContent>
        <TabsContent value="website" className="mt-4 flex flex-col gap-4">
          <WebsiteDetailsCard projectId={p.id} />
          {real ? <ProjectWebsiteLink projectId={p.id} url={p.websiteUrl ?? null} /> : <Card><EmptyState icon={<Globe />} title={`Website: ${p.websiteStatus === 'published' ? 'published' : p.websiteStatus === 'generating' ? 'generating' : 'draft'}`}
            body="Generate, edit and publish the property website, with the 3D building view and the AI assistant."
            action={<div className="flex flex-wrap justify-center gap-2">
              <Link to={`/projects/${p.id}/website`} className={buttonVariants({ variant: 'ai' })}><Sparkles />Open website studio</Link>
              {ownPage && <Link to={hereLink(site!, ownPage)} className={buttonVariants({ variant: 'secondary' })}>Open its page on the website</Link>}
              {!ownPage && p.websiteStatus === 'published' && <Link to={`/site/${p.id}`} target="_blank" rel="noopener" className={buttonVariants({ variant: 'secondary' })}>View public page<span className="sr-only"> (opens in a new tab)</span></Link>}
            </div>} /></Card>}
        </TabsContent>
      </Tabs>
    </div>
  );
}
