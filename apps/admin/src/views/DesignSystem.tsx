/** Living component reference. Every component in every state, in the current theme. */
import { useState, type ReactNode } from 'react';
import * as D from '@radix-ui/react-dialog';
import { Bot, Inbox, Phone, Plus, Settings, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Field, Input, SearchField, Select } from '@/components/ui/input';
import { Checkbox, Switch, Tabs, TabsContent, TabsList, TabsTrigger, Tooltip } from '@/components/ui/controls';
import { Dialog, DialogClose, DialogContent, DialogTrigger, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger, SheetContent } from '@/components/ui/overlay';
import { Avatar, EmptyState, ErrorState, Pagination, Skeleton, toast } from '@/components/ui/feedback';
import { MetricCard } from '@/components/ui/metric-card';
import { AutomationPill, QualificationPill, SimulatedBadge } from '@/components/domain/StatusPill';
import { Pipeline } from '@/components/domain/Pipeline';
import { ConversationBubble, ExtractionField, Waveform } from '@/components/domain/LiveCall';
import { dashboardSummary } from '@/data/mock/dataset';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Card id={id}>
      <CardHeader title={title} />
      <CardBody className="flex flex-col gap-5">{children}</CardBody>
    </Card>
  );
}
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex flex-col gap-2"><p className="text-xs font-semibold text-fg-muted">{label}</p><div className="flex flex-wrap items-center gap-3">{children}</div></div>
);

const SWATCHES = [
  ['Page', '--fms-bg-page'], ['Surface', '--fms-bg-surface'], ['Sunken', '--fms-bg-sunken'], ['Border', '--fms-border'],
  ['Text', '--fms-text'], ['Secondary', '--fms-text-secondary'], ['Muted', '--fms-text-muted'], ['Accent', '--fms-accent'],
  ['AI', '--fms-ai'], ['Success', '--fms-success'], ['Warning', '--fms-warning'], ['Error', '--fms-error'],
];

export function DesignSystemPage() {
  const [sw, setSw] = useState(true);
  const [cb, setCb] = useState<boolean | 'indeterminate'>('indeterminate');
  const [page, setPage] = useState(1);
  const [sheet, setSheet] = useState(false);
  const [loading, setLoading] = useState(false);

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h2 className="text-xl font-semibold text-fg">Design system</h2>
        <p className="text-sm text-fg-secondary">Direction D · Plus Jakarta Sans · tokens from <code className="rounded-sm bg-sunken px-1">@fms/design-tokens</code>. Toggle the theme in the top bar to review dark mode.</p>
      </div>

      <Section id="colour" title="Colour">
        <ul className="grid grid-cols-6 gap-3 max-lg:grid-cols-4 max-sm:grid-cols-2">
          {SWATCHES.map(([name, v]) => (
            <li key={v} className="overflow-hidden rounded-md border border-default">
              <div className="h-12" style={{ background: `var(${v})` }} />
              <div className="p-2"><p className="text-xs font-semibold text-fg">{name}</p><p className="truncate text-[11px] text-fg-muted">{v}</p></div>
            </li>
          ))}
        </ul>
        <Row label="Pipeline ramp (stage 1 → 7)">
          <div className="flex w-full overflow-hidden rounded-md">{Array.from({ length: 7 }, (_, i) => <div key={i} className="h-6 flex-1" style={{ background: `var(--fms-stage-${i + 1})` }} />)}</div>
        </Row>
      </Section>

      <Section id="type" title="Typography">
        <div className="space-y-2">
          <p className="text-2xl font-semibold tracking-tight">2xl · 30 Semibold — ₹44.6 Cr booked</p>
          <p className="text-xl font-semibold">xl · 24 Semibold — Leads</p>
          <p className="text-lg font-semibold">lg · 20 Semibold — Needs your attention</p>
          <p className="text-md font-semibold">md · 16 Semibold — Card title</p>
          <p className="text-base">base · 14 Regular — Body copy for tables and forms. 3 BHK · ₹1.05–1.25 Cr</p>
          <p className="text-sm text-fg-secondary">sm · 13 — Secondary information</p>
          <p className="text-xs text-fg-muted">xs · 12 — Captions and timestamps</p>
        </div>
        <Row label="Indian languages (Noto Sans Devanagari / Gujarati fallback)">
          <p className="text-md">हिंदी: मुझे खारघर में 3 BHK चाहिए।</p>
          <p className="text-md">मराठी: साइट भेट शनिवारी ठेवूया.</p>
          <p className="text-md">ગુજરાતી: મારું બજેટ ₹1.2 કરોડ છે.</p>
        </Row>
      </Section>

      <Section id="buttons" title="Buttons">
        <Row label="Variants">
          <Button><Plus />Primary</Button><Button variant="secondary">Secondary</Button><Button variant="ghost">Ghost</Button>
          <Button variant="ai"><Bot />AI action</Button><Button variant="destructive"><Trash2 />Delete</Button><Button variant="link">Link</Button>
        </Row>
        <Row label="Sizes · icon · states">
          <Button size="sm">Small</Button><Button>Medium</Button><Button size="lg">Large</Button>
          <Tooltip content="Settings" side="top"><Button variant="secondary" size="icon" aria-label="Settings"><Settings /></Button></Tooltip>
          <Button loading={loading} onClick={() => { setLoading(true); setTimeout(() => setLoading(false), 1500); }}>{loading ? 'Saving…' : 'Click to load'}</Button>
          <Button disabled>Disabled</Button>
        </Row>
      </Section>

      <Section id="inputs" title="Form controls">
        <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-2 max-sm:grid-cols-1">
          <Field label="Customer name" hint="As it appears on ID">{(p) => <Input placeholder="e.g. Rohan Deshmukh" {...p} />}</Field>
          <Field label="Phone" error="Enter a 10-digit mobile number">{(p) => <Input defaultValue="98201" inputMode="tel" {...p} />}</Field>
          <Field label="Project">{(p) => <Select {...p}><option>Aaranya Residences</option><option>Seawoods Crest</option></Select>}</Field>
          <Field label="Search">{(p) => <SearchField placeholder="Search leads" shortcut="/" {...p} />}</Field>
          <Field label="Disabled">{(p) => <Input disabled value="Read only" {...p} />}</Field>
        </div>
        <Row label="Toggles">
          <label className="flex items-center gap-2 text-sm"><Switch checked={sw} onCheckedChange={setSw} />AI follow-up {sw ? 'on' : 'off'}</label>
          <label className="flex items-center gap-2 text-sm"><Checkbox checked={cb} onCheckedChange={setCb} />Select all</label>
          <label className="flex items-center gap-2 text-sm"><Checkbox defaultChecked />Checked</label>
          <label className="flex items-center gap-2 text-sm text-fg-muted"><Checkbox disabled />Disabled</label>
        </Row>
        <Tabs defaultValue="all">
          <TabsList aria-label="Example filter"><TabsTrigger value="all">All</TabsTrigger><TabsTrigger value="hot">Hot</TabsTrigger><TabsTrigger value="cold">Cold</TabsTrigger></TabsList>
          <TabsContent value="all" className="pt-2 text-sm text-fg-secondary">Segmented tabs filter lists in place.</TabsContent>
          <TabsContent value="hot" className="pt-2 text-sm text-fg-secondary">Hot leads.</TabsContent>
          <TabsContent value="cold" className="pt-2 text-sm text-fg-secondary">Cold leads.</TabsContent>
        </Tabs>
      </Section>

      <Section id="status" title="Badges & status">
        <Row label="Tones"><Badge>Neutral</Badge><Badge tone="accent">Accent</Badge><Badge tone="ai">AI</Badge><Badge tone="success">Success</Badge><Badge tone="warning">Warning</Badge><Badge tone="error">Error</Badge><Badge tone="info">Info</Badge><SimulatedBadge /></Row>
        <Row label="Qualification (glyph + text)"><QualificationPill status="new" /><QualificationPill status="in_progress" /><QualificationPill status="qualified" /><QualificationPill status="not_qualified" /></Row>
        <Row label="Automation"><AutomationPill status="running" /><AutomationPill status="paused" /><AutomationPill status="failed" /><AutomationPill status="completed" /><AutomationPill status="not_enrolled" /></Row>
        <Row label="Avatars"><Avatar name="Kavya Rao" size="sm" /><Avatar name="Rohan Deshmukh" /><Avatar name="Saanvi AI" tone="ai" size="lg" /></Row>
      </Section>

      <Section id="data" title="Data display">
        <div className="grid grid-cols-3 gap-4 max-lg:grid-cols-1">
          <MetricCard label="New leads" value="2,480" delta={{ text: '12%' }} hint="vs last month" />
          <MetricCard label="Cost per lead" value="₹412" delta={{ text: '4%', positive: false }} hint="vs last month" />
          <MetricCard label="Bookings" value="38" hint="₹44.6 Cr" />
        </div>
        <Pipeline counts={dashboardSummary.stageCounts} />
        <Pagination page={page} pageCount={12} onPage={setPage} total={2480} label="leads" />
      </Section>

      <Section id="overlays" title="Overlays & feedback">
        <Row label="Triggers">
          <Dialog>
            <DialogTrigger asChild><Button variant="secondary">Open dialog</Button></DialogTrigger>
            <DialogContent title="Pause AI follow-up?" description="Rohan won’t receive automated calls or messages until you resume." size="sm"
              footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><DialogClose asChild><Button onClick={() => toast({ tone: 'success', title: 'Follow-up paused (simulated)' })}>Pause</Button></DialogClose></>}>
              <p className="text-sm text-fg-secondary">You can resume at any time from the lead’s page.</p>
            </DialogContent>
          </Dialog>
          <D.Root open={sheet} onOpenChange={setSheet}>
            <Button variant="secondary" onClick={() => setSheet(true)}>Open drawer</Button>
            <SheetContent title="Lead drawer"><div className="p-5 text-sm text-fg-secondary">Record drawers slide from the right; 440 px on desktop, near full-width on phones.</div></SheetContent>
          </D.Root>
          <DropdownMenu>
            <DropdownMenuTrigger asChild><Button variant="secondary">Menu</Button></DropdownMenuTrigger>
            <DropdownMenuContent align="start"><DropdownMenuItem><Phone />Call</DropdownMenuItem><DropdownMenuItem><Inbox />Message</DropdownMenuItem><DropdownMenuSeparator /><DropdownMenuItem className="text-error"><Trash2 />Remove</DropdownMenuItem></DropdownMenuContent>
          </DropdownMenu>
          <Button variant="secondary" onClick={() => toast({ tone: 'success', title: 'Lead saved', body: 'Rohan Deshmukh moved to Site visit.' })}>Show toast</Button>
        </Row>
        <div className="grid grid-cols-2 gap-4 max-md:grid-cols-1">
          <Card><EmptyState icon={<Inbox />} title="Inbox zero" body="New replies from leads will appear here." action={<Button variant="secondary" size="sm">Refresh</Button>} /></Card>
          <div className="flex flex-col gap-3"><ErrorState body="The leads service didn’t respond (simulated)." onRetry={() => toast({ tone: 'info', title: 'Retrying…' })} /><Skeleton className="h-10" /><Skeleton className="h-10 w-2/3" /></div>
        </div>
      </Section>

      <Section id="live-call" title="Live AI call (simulated)">
        <div className="grid grid-cols-[minmax(0,1fr)_320px] gap-5 max-lg:grid-cols-1">
          <div className="flex flex-col gap-3 rounded-md bg-page p-4">
            <div className="flex items-center gap-3"><Avatar name="Saanvi AI" tone="ai" /><Waveform /><SimulatedBadge /></div>
            <ConversationBubble role="ai" speaker="Saanvi (AI)" time="02:14" text="Aapka budget roughly kitna hai, Rohan ji?" translation="Roughly what is your budget, Rohan?" />
            <ConversationBubble role="customer" speaker="Rohan Deshmukh" time="02:19" text="1.1 se 1.25 crore ke beech, 3 BHK chahiye." translation="Between 1.1 and 1.25 crore, need a 3 BHK." />
          </div>
          <div className="flex flex-col gap-2">
            <ExtractionField label="Property type" value="3 BHK" state="confirmed" />
            <ExtractionField label="Budget" value="₹1.10–1.25 Cr" state="provisional" />
            <ExtractionField label="Site visit" state="pending" />
          </div>
        </div>
      </Section>
    </div>
  );
}
