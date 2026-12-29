/**
 * Flats & bookings of a builder project: every flat as free, on hold or sold; one flat with its hold, booking, payments
 * and papers; and all bookings, late payments first. The flats come from the admin's list (Excel or CSV).
 */
import { useState } from 'react';
import { Check, Clock, Upload } from 'lucide-react';
import { House, KeyRound } from '@/components/ui/icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Segmented } from '@/components/ui/controls';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { Dialog, SheetContent } from '@/components/ui/overlay';
import { useFlats } from '@/data/queries';
import { bookingBook, FLAT_DOCUMENTS, received } from '@/data/flats';
import type { Flat, FlatStatus, ID } from '@/data/types';
import { useMediaQuery } from '@/lib/useMediaQuery';
import { cn } from '@/lib/cn';
import { env } from '@/lib/env';
import { formatCount, formatINR } from '@/lib/format';
import { actsAsBusinessAdmin, useSession } from '@/store/session';
import { dayOf, FlatPanel, STATUS_LABEL } from './FlatPanel';
import { FlatListDialog } from './FlatListDialog';

const CELL: Record<FlatStatus, string> = {
  free: 'border-success/45 bg-success-subtle text-success',
  hold: 'border-warning bg-warning-subtle text-warning',
  sold: 'border-transparent bg-[var(--fms-navy-2)] text-white',
};

export function Flats({ projectId, projectName }: { projectId: ID; projectName: string }) {
  const admin = useSession((s) => env.data !== 'api' || actsAsBusinessAdmin(s));
  const [uploading, setUploading] = useState(false);
  const q = useFlats(projectId);
  const upload = (primary?: boolean) => admin && <Button variant={primary ? 'primary' : 'secondary'} size={primary ? 'md' : 'sm'} onClick={() => setUploading(true)}><Upload />Upload flat list</Button>;
  return (
    <>
      {q.isPending ? <Skeleton className="h-96" />
        : q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} />
        : q.data.length === 0 ? <Card><EmptyState icon={<House />} title="No flats added yet" action={upload(true)}
          body={admin ? 'Upload the project’s flat list from Excel or a CSV file. Then everyone sees which flats are free, on hold or sold.' : 'Your business admin can upload the project’s flat list. Then you see here which flats are free, on hold or sold.'} /></Card>
        : <FlatMap flats={q.data} admin={admin} upload={upload()} />}
      <Dialog open={uploading} onOpenChange={setUploading}>{uploading && <FlatListDialog projectId={projectId} projectName={projectName} onDone={() => setUploading(false)} />}</Dialog>
    </>
  );
}

function FlatMap({ flats, admin, upload }: { flats: Flat[]; admin: boolean; upload: React.ReactNode }) {
  const towers = [...new Set(flats.map((f) => f.tower))];
  const types = [...new Set(flats.map((f) => f.configuration))].sort();
  const [picked, setTower] = useState(towers[0]!);
  const tower = towers.includes(picked) ? picked : towers[0]!;
  const [show, setShow] = useState<'all' | FlatStatus>('all');
  const [type, setType] = useState('all');
  const [pick, setPick] = useState<ID | null>(null);
  const wide = useMediaQuery('(min-width: 64rem)');
  const here = flats.filter((f) => f.tower === tower);
  const chosen = flats.find((f) => f.id === pick);
  const panel = chosen && <FlatPanel key={chosen.id} flat={chosen} manyTowers={towers.length > 1} admin={admin} />;

  const floors = [...new Set(here.map((f) => f.floor))].map((floor) => here.filter((f) => f.floor === floor));
  const most = Math.max(...floors.map((f) => f.length));
  // Plots and villas all sit on one "floor": those wrap. A tower keeps one column per flat, with the type on top when every floor is alike.
  const wrap = most > 12;
  const alike = !wrap && floors.every((f) => f.map((x) => x.configuration).join() === floors[0]!.map((x) => x.configuration).join());
  const columns = { gridTemplateColumns: wrap ? 'repeat(auto-fill, minmax(3.5rem, 1fr))' : `repeat(${most}, minmax(2.3rem, 1fr))` };

  const open = (f: Flat) => { setTower(f.tower); setPick(f.id); };
  const openFromList = (f: Flat) => { open(f); if (wide) document.getElementById('flat-map')?.scrollIntoView?.({ block: 'start' }); };

  return (
    <div className="flex flex-col gap-4">
      <div id="flat-map" className="grid scroll-mt-20 grid-cols-[minmax(0,1fr)_400px] items-start gap-4 max-lg:grid-cols-1">
        <Card>
          <CardHeader title={towers.length > 1 ? 'Every flat, tower by tower' : 'Every flat in the project'} description="Choose a flat to see it, hold it or book it." action={upload} />
          <CardBody className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-3">
              {towers.length > 1 && <Segmented label="Tower" value={tower} onChange={(t) => { setTower(t); setPick(null); }} options={towers.map((t) => ({ value: t, label: towerName(t) }))} />}
              <Segmented label="Show flats" value={show} onChange={setShow} options={[{ value: 'all', label: `All ${formatCount(here.length)}` }, ...(['free', 'hold', 'sold'] as const).map((s) => ({ value: s, label: `${STATUS_LABEL[s]} ${formatCount(here.filter((f) => f.status === s).length)}` }))]} />
              {types.length > 1 && <Segmented label="Flat type" value={type} onChange={setType} options={[{ value: 'all', label: 'Any type' }, ...types.map((t) => ({ value: t, label: t }))]} />}
            </div>
            <div className="-mx-1 overflow-x-auto p-1" role="region" aria-label="Flats by floor" tabIndex={0}>
              <div className="flex min-w-fit flex-col gap-1.5 max-sm:gap-1">
                {alike && <div aria-hidden className="flex gap-1.5"><span className="w-7 shrink-0 max-sm:w-5" /><div className="grid flex-1 gap-1.5 max-sm:gap-1" style={columns}>{floors[0]!.map((f) => <span key={f.id} className="text-center text-xs font-medium text-fg-muted max-sm:text-[11px]">{f.configuration}</span>)}</div></div>}
                {floors.map((row) => (
                  <div key={row[0]!.floor} className="flex gap-1.5">
                    <span className="tabular w-7 shrink-0 self-center max-sm:w-5 text-xs text-fg-muted"><span className="sr-only">Floor </span>{row[0]!.floor === 0 ? 'G' : row[0]!.floor}</span>
                    <div className="grid flex-1 gap-1.5 max-sm:gap-1" style={columns}>
                      {row.map((f) => {
                        const dim = (show !== 'all' && f.status !== show) || (type !== 'all' && f.configuration !== type);
                        const Icon = f.status === 'hold' ? Clock : f.status === 'sold' ? Check : null;
                        return (
                          <button key={f.id} type="button" onClick={() => open(f)} aria-pressed={pick === f.id} aria-label={`Flat ${f.unitNo}, ${f.configuration}, ${STATUS_LABEL[f.status]}`}
                            className={cn('tabular flex min-h-9 flex-wrap items-center justify-center gap-x-1 rounded-sm border px-1 text-sm font-semibold transition-opacity transition-fms max-sm:min-h-11 max-sm:text-xs [&_svg]:size-3 [&_svg]:shrink-0', CELL[f.status], dim && 'opacity-20', pick === f.id && 'outline-2 outline-offset-2 outline-[var(--fms-focus)]')}>
                            {f.unitNo}{Icon && <Icon strokeWidth={3} aria-hidden />}{!alike && <span className="w-full text-center text-[11px] font-medium">{f.configuration}</span>}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </CardBody>
        </Card>
        {wide && <Card className="sticky top-20 max-h-[calc(100dvh-6rem)] overflow-y-auto">{panel ?? <CardBody><p className="text-sm text-fg-muted">Choose a flat to see its price, booking, payments and documents.</p></CardBody>}</Card>}
      </div>
      {!wide && <Dialog open={!!chosen} onOpenChange={(o) => !o && setPick(null)}><SheetContent title={`Flat ${chosen?.unitNo ?? ''}`} hideTitle><div className="overflow-y-auto">{panel}</div></SheetContent></Dialog>}
      <Bookings flats={flats} manyTowers={towers.length > 1} onOpen={openFromList} />
    </div>
  );
}

/** "A" reads as "Tower A"; a name such as "Wing 2" stays as typed. */
const towerName = (t: string) => (t === '' ? 'Other' : t.length <= 2 ? `Tower ${t}` : t);

function Bookings({ flats, manyTowers, onOpen }: { flats: Flat[]; manyTowers: boolean; onOpen: (f: Flat) => void }) {
  const [all, setAll] = useState(false);
  const own = useSession((s) => env.data === 'api' && s.session?.role === 'sales_executive');
  const book = bookingBook(flats);
  const money = [
    ['Booking value', formatINR(book.value), `${formatCount(book.rows.length)} ${book.rows.length === 1 ? 'flat' : 'flats'} booked`], ['Received', formatINR(book.received), 'From all customers'],
    ['Due in 30 days', formatINR(book.soon), 'Next instalments'], ['Late', formatINR(book.late), book.lateCount ? `${formatCount(book.lateCount)} ${book.lateCount === 1 ? 'customer' : 'customers'} to call` : 'Nobody is late'],
  ] as const;
  return (
    <Card>
      <CardHeader title="Bookings and payments" description={`${own ? 'Your own customers. ' : ''}Late payments come first, then the next ones due.`} />
      {book.rows.length === 0 ? <EmptyState icon={<KeyRound />} title="No bookings yet" body="Choose a free flat above and book it for a customer. Payments and documents then show here." /> : (
        <CardBody className="flex flex-col gap-5">
          <dl className="grid grid-cols-4 gap-4 max-lg:grid-cols-2">{money.map(([k, v, h]) => <div key={k}><dt className="text-sm text-fg-secondary">{k}</dt><dd className={cn('tabular text-xl font-bold', k === 'Late' && book.late > 0 ? 'text-error' : 'text-fg')}>{v}</dd><dd className="text-xs text-fg-muted">{h}</dd></div>)}</dl>
          <ul className="divide-y divide-[var(--fms-border-subtle)] border-t border-default">{(all ? book.rows : book.rows.slice(0, 8)).map(({ flat: f, booking: b, wait }) => (
            <li key={f.id}><button type="button" onClick={() => onOpen(f)} className="grid w-full grid-cols-[4.5rem_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.5fr)_8.5rem] items-center gap-3 py-3 text-left text-sm hover:bg-hover max-md:grid-cols-[3.5rem_minmax(0,1fr)_auto]">
              <span className="tabular break-words font-semibold text-fg">{manyTowers && f.tower ? `${f.tower} ` : ''}{f.unitNo}</span>
              <span className="min-w-0"><span className="block truncate font-medium text-fg">{b.customerName}</span><span className="text-xs text-fg-muted">{f.configuration}{b.soldBy && ` · ${b.soldBy}`}</span></span>
              <span className="tabular text-fg-secondary max-md:hidden">{formatINR(received(b))} of {formatINR(b.price)}</span>
              {wait ? <span className="max-md:text-right"><span className={cn('tabular block font-semibold', wait.state === 'late' ? 'text-error' : 'text-fg')}>{formatINR(wait.left)} {wait.state === 'late' ? 'late' : wait.dueOn ? 'due' : 'next'}</span><span className="text-xs text-fg-muted">{wait.label}{wait.dueOn && `, ${dayOf(wait.dueOn)}`}</span></span> : <span className="font-semibold text-success">Fully paid</span>}
              <span className="max-md:hidden"><Badge tone={b.documents.length === FLAT_DOCUMENTS.length ? 'success' : 'neutral'}>{b.documents.length} of {FLAT_DOCUMENTS.length} documents</Badge></span>
            </button></li>))}</ul>
          {!all && book.rows.length > 8 && <Button variant="secondary" size="sm" className="self-start" onClick={() => setAll(true)}>Show all {formatCount(book.rows.length)} bookings</Button>}
        </CardBody>
      )}
    </Card>
  );
}
