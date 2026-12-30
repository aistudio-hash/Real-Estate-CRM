import { useMemo, useState } from 'react';
import { useNavigate } from '@/lib/router';
import { Controller, useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import type { ColumnDef } from '@tanstack/react-table';
import { Plus } from 'lucide-react';
import { Store } from '@/components/ui/icons';
import { useBusinesses, useCreateBusiness } from '@/data/queries';
import { businessSchema, type BusinessInput } from '@/data/schemas';
import { RepositoryError } from '@/data/repositories';
import type { BusinessDetail, Language } from '@/data/types';
import { formatCount } from '@/lib/format';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input, SearchField, Select } from '@/components/ui/input';
import { Checkbox, Segmented } from '@/components/ui/controls';
import { DataTable } from '@/components/ui/data-table';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';
import { Avatar, EmptyState, ErrorState, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { PageHeader } from '@/components/ui/page-header';
import { BusinessStatusPill, HealthPill } from '@/components/domain/PlatformPills';

const columns: ColumnDef<BusinessDetail, unknown>[] = [
  { id: 'name', header: 'Business', accessorKey: 'name', cell: ({ row: { original: b } }) => (
    <span className="flex items-center gap-3"><Avatar name={b.name} size="sm" tone="accent" /><span><span className="block font-semibold text-fg">{b.name}</span><span className="block text-xs text-fg-muted">{b.city} · since {b.createdAt}</span></span></span>) },
  { id: 'plan', header: 'Plan', accessorKey: 'plan', cell: ({ getValue }) => <span className="text-fg-secondary">{getValue() as string}</span> },
  { id: 'users', header: 'Users', accessorKey: 'users', cell: ({ getValue }) => <span className="tabular text-fg-secondary">{getValue() as number}</span> },
  { id: 'projects', header: 'Projects', accessorKey: 'projects', cell: ({ getValue }) => <span className="tabular text-fg-secondary">{getValue() as number}</span> },
  { id: 'leads', header: 'Leads (month)', accessorKey: 'leadsThisMonth', cell: ({ getValue }) => <span className="tabular text-fg-secondary">{formatCount(getValue() as number)}</span> },
  { id: 'health', header: 'Health', accessorKey: 'health', cell: ({ row: { original: b } }) => <HealthPill health={b.health} /> },
  { id: 'status', header: 'Status', accessorKey: 'status', cell: ({ row: { original: b } }) => <BusinessStatusPill status={b.status} /> },
];

export function BusinessesPage() {
  const q = useBusinesses();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'active' | 'suspended'>('all');
  const [open, setOpen] = useState(false);
  const rows = useMemo(() => (q.data ?? []).filter((b) => (status === 'all' || b.status === status) && b.name.toLowerCase().includes(search.trim().toLowerCase())), [q.data, search, status]);
  const count = (s: 'active' | 'suspended') => (q.data ?? []).filter((b) => b.status === s).length;

  return (
    <div className="fms-page">
      <PageHeader title="Businesses" description="Every developer or agency running on your platform." actions={<Button onClick={() => setOpen(true)}><Plus />New business</Button>} />
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-subtle p-4">
          <SearchField aria-label="Search businesses" placeholder="Search by name" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full max-w-xs max-md:max-w-none" />
          <div className="min-w-0 max-w-full">
            <Segmented label="Filter by status" value={status} onChange={setStatus} options={[
              { value: 'all', label: <>All<span className="tabular text-xs text-fg-secondary">{q.data?.length ?? 0}</span></> },
              { value: 'active', label: <>Active<span className="tabular text-xs text-fg-secondary">{count('active')}</span></> },
              { value: 'suspended', label: <>Suspended<span className="tabular text-xs text-fg-secondary">{count('suspended')}</span></> },
            ]} />
          </div>
        </div>
        {q.isError ? <div className="p-4"><ErrorState body={q.error.message} onRetry={() => q.refetch()} /></div> : (
          <DataTable data={rows} loading={q.isPending} columns={columns} caption="Businesses" getRowId={(b) => b.id} onRowClick={(b) => navigate(`/admin/businesses/${b.id}`)}
            empty={<EmptyState icon={<Store />} title="No businesses match" body="Clear the search or status filter." />}
            renderCard={(b) => (
              <span className="flex items-start gap-3">
                <Avatar name={b.name} size="sm" tone="accent" className="mt-0.5" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2"><span className="truncate font-semibold text-fg">{b.name}</span><BusinessStatusPill status={b.status} /></span>
                  <span className="mt-0.5 block text-xs text-fg-muted">{b.city} · {b.plan} · {b.users} users · {b.projects} projects · {formatCount(b.leadsThisMonth)} leads</span>
                  <span className="mt-1.5 block"><HealthPill health={b.health} /></span>
                </span>
              </span>
            )} />
        )}
      </Card>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && <NewBusinessDialog onDone={(b) => { setOpen(false); toast({ tone: 'success', title: `${b.name} created`, body: `Invitation to ${b.ownerEmail} simulated — no email sent.` }); navigate(`/admin/businesses/${b.id}`); }} />}
      </Dialog>
    </div>
  );
}

const LANGS: Language[] = ['Hindi', 'English', 'Marathi', 'Gujarati'];

function NewBusinessDialog({ onDone }: { onDone: (b: BusinessDetail) => void }) {
  const create = useCreateBusiness();
  const { register, handleSubmit, control, setError, formState: { errors } } = useForm<BusinessInput>({
    resolver: zodResolver(businessSchema),
    defaultValues: { name: '', legalName: '', city: '', plan: 'Growth', ownerName: '', ownerEmail: '', ownerPhone: '', languages: ['English', 'Hindi'] },
  });
  const submit = handleSubmit((v) => create.mutate(v, {
    onSuccess: onDone,
    onError: (e) => { if (e instanceof RepositoryError && e.field) setError(e.field as keyof BusinessInput, { message: e.message }); },
  }));
  const bannerError = create.error && !(create.error instanceof RepositoryError && create.error.field) ? create.error.message : null;

  return (
    <DialogContent title="New business" description="Creates the workspace and invites the owner as Business admin." size="lg"
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose><Button type="submit" form="new-business" loading={create.isPending}>Create business</Button></>}>
      <form id="new-business" noValidate onSubmit={submit} className="flex flex-col gap-5">
        <FormError message={bannerError} />
        <fieldset className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <legend className="mb-3 text-sm font-medium text-fg-secondary">Business</legend>
          <FormField label="Display name" error={errors.name?.message}>{(p) => <Input placeholder="e.g. Deccan Heights Realty" {...p} {...register('name')} />}</FormField>
          <FormField label="Registered legal name" error={errors.legalName?.message}>{(p) => <Input placeholder="… Pvt. Ltd." {...p} {...register('legalName')} />}</FormField>
          <FormField label="City" error={errors.city?.message}>{(p) => <Input placeholder="e.g. Pune" {...p} {...register('city')} />}</FormField>
          <FormField label="Plan" error={errors.plan?.message}>{(p) => <Select {...p} {...register('plan')}><option>Standard</option><option>Growth</option><option>Enterprise</option></Select>}</FormField>
        </fieldset>
        <fieldset className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          <legend className="mb-3 text-sm font-medium text-fg-secondary">Owner (Business admin)</legend>
          <FormField label="Full name" error={errors.ownerName?.message}>{(p) => <Input autoComplete="off" {...p} {...register('ownerName')} />}</FormField>
          <FormField label="Work email" error={errors.ownerEmail?.message}>{(p) => <Input type="email" autoComplete="off" {...p} {...register('ownerEmail')} />}</FormField>
          <FormField label="Mobile" error={errors.ownerPhone?.message} hint="10 digits, +91 optional">{(p) => <Input inputMode="tel" placeholder="98765 43210" {...p} {...register('ownerPhone')} />}</FormField>
        </fieldset>
        <Controller control={control} name="languages" render={({ field }) => (
          <fieldset aria-describedby={errors.languages ? 'lang-err' : undefined}>
            <legend className="text-sm font-semibold text-fg">Customer languages</legend>
            <div className="mt-2 flex flex-wrap gap-4">
              {LANGS.map((l) => (
                <label key={l} className="flex items-center gap-2 text-sm text-fg-secondary">
                  <Checkbox checked={field.value.includes(l)} onCheckedChange={(on) => field.onChange(on ? [...field.value, l] : field.value.filter((x) => x !== l))} />{l}
                </label>
              ))}
            </div>
            {errors.languages && <p id="lang-err" className="mt-1.5 text-xs font-medium text-error">{errors.languages.message}</p>}
          </fieldset>
        )} />
      </form>
    </DialogContent>
  );
}
