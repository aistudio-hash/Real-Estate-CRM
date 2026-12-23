import { useRef, useState, type FormEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';
import { useSetQualification } from '@/data/queries';
import type { QualificationInput } from '@/data/schemas';
import { markTitle, QUALIFICATION_LABEL } from '@/data/stages';
import type { Lead } from '@/data/types';
import { Button } from '@/components/ui/button';
import { FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { Dialog, DialogContent, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/overlay';
import { toast } from '@/components/ui/feedback';

/** Kept word for word on the lead: the message rules look for "Wrong number". */
const REASONS = ['Budget too low', 'Location does not match', 'Wrong number', 'Bought elsewhere', 'Not interested'];

/** "Mark as…": a person says whether the lead is worth following. Not a fit asks why first. */
export function QualificationMenu({ lead }: { lead: Lead }) {
  const mark = useSetQualification();
  const [asking, setAsking] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const save = (input: QualificationInput) => mark.mutate({ id: lead.id, input }, {
    onSuccess: () => { setAsking(false); toast({ tone: 'success', title: markTitle(input.value), body: lead.customerName }); },
    onError: (e) => toast({ tone: 'error', title: 'Couldn’t mark the lead', body: e.message }),
  });
  const item = (value: 'qualified' | 'not_qualified', onSelect: () => void) => (
    <DropdownMenuItem disabled={value === lead.qualification} onSelect={onSelect}>
      {value === lead.qualification ? <Check /> : <span className="size-4" aria-hidden />}{QUALIFICATION_LABEL[value]}
    </DropdownMenuItem>
  );
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild><Button ref={button} variant="secondary" loading={mark.isPending}>Mark as…<ChevronDown /></Button></DropdownMenuTrigger>
        <DropdownMenuContent>
          {item('qualified', () => save({ value: 'qualified' }))}
          {item('not_qualified', () => setAsking(true))}
          {(lead.qualification === 'qualified' || lead.qualification === 'not_qualified') && (
            <DropdownMenuItem onSelect={() => save({ value: 'in_progress' })}><span className="size-4" aria-hidden />Back to in progress</DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
      <Dialog open={asking} onOpenChange={setAsking}>
        <DialogContent size="sm" onCloseAutoFocus={() => button.current?.focus()} title={`Mark ${lead.customerName} as Not a fit?`} description="Follow-ups and automatic calls and messages to this customer stop."
          footer={<><Button variant="secondary" onClick={() => setAsking(false)}>Cancel</Button><Button type="submit" form="not-a-fit-form" loading={mark.isPending}>Mark as Not a fit</Button></>}>
          <ReasonForm onSave={(reason) => save({ value: 'not_qualified', reason })} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReasonForm({ onSave }: { onSave: (reason: string) => void }) {
  const [pick, setPick] = useState('');
  const [text, setText] = useState('');
  const [error, setError] = useState<string>();
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const reason = pick === 'Other' ? text.trim() : pick;
    if (reason) onSave(reason); else setError(pick ? 'Write the reason in a few words' : 'Pick a reason');
  };
  return (
    <form id="not-a-fit-form" onSubmit={submit} noValidate className="flex flex-col gap-4">
      <FormField label="Why?" error={pick ? undefined : error}>{(a) => (
        <Select {...a} value={pick} onChange={(e) => { setPick(e.target.value); setError(undefined); }}>
          <option value="">Pick a reason</option>
          {[...REASONS, 'Other'].map((r) => <option key={r}>{r}</option>)}
        </Select>
      )}</FormField>
      {pick === 'Other' && <FormField label="Reason" error={error}>{(a) => (
        <Input {...a} maxLength={120} placeholder="Moved to another city" value={text} onChange={(e) => { setText(e.target.value); setError(undefined); }} />
      )}</FormField>}
    </form>
  );
}
