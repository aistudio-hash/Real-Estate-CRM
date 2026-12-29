/**
 * Add / edit lead — one sheet for the whole app (opened through useLeadForm).
 * Validation is leadSchema (create) or leadEditSchema (edit); the repository re-validates and
 * may answer "possible duplicate" on the phone field, which the user can override deliberately.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from '@/lib/router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import * as D from '@radix-ui/react-dialog';
import { CopyCheck } from 'lucide-react';
import { canOffer, ProjectOptions } from './ProjectOptions';
import { useCreateLead, useProjects, useTeam, useUpdateLead } from '@/data/queries';
import { LEAD_SOURCE_OPTIONS, leadEditSchema, leadSchema, type LeadInput } from '@/data/schemas';
import { RepositoryError } from '@/data/repositories';
import type { Lead } from '@/data/types';
import { env } from '@/lib/env';
import { useLeadForm } from '@/store/leadForm';
import { useSession } from '@/store/session';
import { Button } from '@/components/ui/button';
import { Input, Select, Textarea } from '@/components/ui/input';
import { SheetContent } from '@/components/ui/overlay';
import { FormError, FormField } from '@/components/ui/form';
import { toast } from '@/components/ui/feedback';

const LANGS = ['Hindi', 'English', 'Marathi', 'Gujarati'] as const;
const TYPES = ['1 BHK', '2 BHK', '3 BHK', '4 BHK', 'Villa', 'Plot'];
const lakh = (v?: number) => (v ? String(Math.round(v / 1e3) / 100) : '');

function defaults(lead: Lead | null): LeadInput {
  if (!lead) return { customerName: '', phone: '', email: '', language: 'Hindi', projectId: 'p1', source: 'Walk-in', ownerId: '', propertyType: '', budgetMinLakh: '', budgetMaxLakh: '', notes: '' };
  return {
    customerName: lead.customerName, phone: '', email: lead.email ?? '', language: lead.language ?? '', projectId: lead.projectId,
    source: lead.source, ownerId: lead.ownerId ?? '', propertyType: lead.requirements.propertyType ?? '',
    budgetMinLakh: lakh(lead.requirements.budgetMin), budgetMaxLakh: lakh(lead.requirements.budgetMax), notes: lead.requirements.notes ?? '',
  };
}

export function LeadFormSheet() {
  const { open, lead, close } = useLeadForm();
  return (
    <D.Root open={open} onOpenChange={(o) => !o && close()}>
      {open && (
        <SheetContent title={lead ? `Edit ${lead.customerName}` : 'Add lead'} width="480px">
          <LeadForm key={lead?.id ?? 'new'} lead={lead} onDone={close} />
        </SheetContent>
      )}
    </D.Root>
  );
}

function LeadForm({ lead, onDone }: { lead: Lead | null; onDone: () => void }) {
  const editing = !!lead;
  const navigate = useNavigate();
  const businessId = useSession((s) => s.session?.businessId ?? s.activeBusinessId ?? undefined);
  const { data: projects = [] } = useProjects(businessId);
  const { data: team = [] } = useTeam();
  const create = useCreateLead();
  const update = useUpdateLead();
  const [duplicateOf, setDuplicateOf] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const { register, handleSubmit, setError, setFocus, setValue, getValues, watch, formState: { errors, isSubmitting } } = useForm<LeadInput>({
    // Edit mode skips the phone field; the cast keeps one form type for both modes.
    resolver: zodResolver((editing ? leadEditSchema : leadSchema) as typeof leadSchema),
    defaultValues: defaults(lead),
  });
  const phone = watch('phone');
  useEffect(() => setDuplicateOf(null), [phone]);
  useEffect(() => setFocus('customerName'), [setFocus]);
  // The options can load after the form opens, and a select then shows its first one: set the value again so both agree.
  useEffect(() => {
    if (projects.length) setValue('projectId', projects.some((p) => p.id === getValues('projectId')) ? getValues('projectId')
      : (projects.find((p) => p.kind !== 'resale') ?? projects.find(canOffer))?.id ?? '');
  }, [projects, getValues, setValue]);
  useEffect(() => { if (team.length) setValue('ownerId', getValues('ownerId')); }, [team, getValues, setValue]);
  // A salesperson's new lead starts as theirs: they cannot work with one that nobody has. (Demo staff and sign-ins share only the name.)
  const seller = useSession((s) => (s.session?.role === 'sales_executive' ? s.session : null));
  const mine = !editing && seller ? team.find((t) => (env.data === 'api' ? t.id === seller.userId : t.name === seller.name))?.id : undefined;
  useEffect(() => { if (mine) setValue('ownerId', mine); }, [mine, setValue]);

  const onError = (e: Error) => {
    if (e instanceof RepositoryError && e.field === 'phone') { setDuplicateOf(e.message); setError('phone', { message: e.message }); return; }
    if (e instanceof RepositoryError && e.field) { setError(e.field as keyof LeadInput, { message: e.message }); return; }
    setFormError(e.message);
  };

  const submit = (allowDuplicate = false) => handleSubmit(async (v) => {
    setFormError(null);
    try {
      if (lead) {
        const { phone: _phone, ...rest } = v; void _phone;
        await update.mutateAsync({ id: lead.id, input: rest });
        toast({ tone: 'success', title: 'Lead updated', body: lead.customerName });
        onDone();
      } else {
        const created = await create.mutateAsync({ input: v, allowDuplicate });
        toast({ tone: 'success', title: 'Lead added', body: `${created.customerName} is in New.` });
        onDone();
        navigate('/leads/' + created.id);
      }
    } catch (e) { onError(e as Error); }
  });

  return (
    <form noValidate onSubmit={(e) => { e.preventDefault(); void submit()(); }} className="flex min-h-0 flex-1 flex-col" aria-label={editing ? 'Edit lead' : 'Add lead'}>
      <div className="flex-1 space-y-4 overflow-y-auto p-5">
        <FormError message={formError} />
        <FormField label="Customer name" error={errors.customerName?.message}>{(a) => <Input {...a} autoComplete="off" {...register('customerName')} />}</FormField>
        {editing ? (
          <div className="rounded-md bg-page p-3 text-sm"><p className="text-xs text-fg-muted">Phone</p><p className="font-medium text-fg">{lead.phoneMasked}</p><p className="mt-1 text-xs text-fg-muted">Numbers can’t be edited — add a new lead for a different number.</p></div>
        ) : (
          <FormField label="Mobile number" hint="Indian mobile, or add the country code for other countries (+44 …). We check it against existing leads." error={errors.phone?.message}>
            {(a) => <Input {...a} type="tel" inputMode="tel" autoComplete="off" placeholder="98765 43210" {...register('phone')} />}
          </FormField>
        )}
        {duplicateOf && (
          <div className="flex flex-wrap items-center gap-2 rounded-md border border-warning/40 bg-warning-subtle p-3 text-sm text-fg" data-testid="duplicate-warning">
            <CopyCheck className="size-4 text-warning" aria-hidden /><span className="flex-1">Possible duplicate. Check before adding a second record.</span>
            <Button type="button" size="sm" variant="secondary" onClick={() => void submit(true)()}>Add anyway</Button>
          </div>
        )}
        <FormField label="Email" optional error={errors.email?.message}>{(a) => <Input {...a} type="email" autoComplete="off" {...register('email')} />}</FormField>
        <div className="grid grid-cols-2 gap-3 max-sm:grid-cols-1">
          <FormField label="Project" error={errors.projectId?.message}>{(a) => <Select {...a} {...register('projectId')}><ProjectOptions projects={projects} forNew keep={lead?.projectId} /></Select>}</FormField>
          <FormField label="Source" error={errors.source?.message}>{(a) => <Select {...a} {...register('source')}>{LEAD_SOURCE_OPTIONS.map((s) => <option key={s}>{s}</option>)}</Select>}</FormField>
          <FormField label="Preferred language">{(a) => <Select {...a} {...register('language')}><option value="">Not known yet</option>{LANGS.map((l) => <option key={l}>{l}</option>)}</Select>}</FormField>
          <FormField label="Owner">{(a) => <Select {...a} {...register('ownerId')}><option value="">Unassigned</option>{team.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>}</FormField>
        </div>
        <fieldset className="space-y-3 border-t border-subtle pt-4">
          <legend className="text-sm font-semibold text-fg">Requirements <span className="font-normal text-fg-muted">(optional — the AI call fills these in)</span></legend>
          <FormField label="Looking for">{(a) => <Select {...a} {...register('propertyType')}><option value="">Not known yet</option>{TYPES.map((t) => <option key={t}>{t}</option>)}</Select>}</FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Budget from (₹ L)" error={errors.budgetMinLakh?.message}>{(a) => <Input {...a} inputMode="decimal" placeholder="80" {...register('budgetMinLakh')} />}</FormField>
            <FormField label="Budget to (₹ L)" error={errors.budgetMaxLakh?.message}>{(a) => <Input {...a} inputMode="decimal" placeholder="95" {...register('budgetMaxLakh')} />}</FormField>
          </div>
          <FormField label="Notes" error={errors.notes?.message}>{(a) => <Textarea {...a} {...register('notes')} />}</FormField>
        </fieldset>
      </div>
      <div className="flex justify-end gap-2 border-t border-subtle p-4">
        <D.Close asChild><Button type="button" variant="secondary">Cancel</Button></D.Close>
        <Button type="submit" loading={isSubmitting}>{editing ? 'Save changes' : 'Add lead'}</Button>
      </div>
    </form>
  );
}
