/**
 * Import leads from a file (real data, admin or manager): CSV, Excel, a Google Sheet download or Meta's Leads Center export.
 * The file is read here in the browser; the rows go through the same checks as a capture address, as leads of a connected source.
 */
import { useState } from 'react';
import { useImportLeads, useSources } from '@/data/queries';
import { readLeadFile, type ImportRow } from '@/data/importFile';
import type { ImportResult } from '@/data/repositories';
import { formatCount } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';
import { Dialog, DialogClose, DialogContent } from '@/components/ui/overlay';

export function ImportLeadsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const sources = (useSources().data ?? []).filter((s) => s.status === 'connected');
  const run = useImportLeads();
  const [sourceId, setSourceId] = useState('');
  const [rows, setRows] = useState<ImportRow[] | null>(null);
  const [fileError, setFileError] = useState<string>();
  const [result, setResult] = useState<ImportResult | null>(null);
  const source = sourceId || sources.find((s) => s.name === 'Meta Ads')?.id || sources[0]?.id || '';
  const close = (o: boolean) => { onOpenChange(o); if (!o) { setRows(null); setResult(null); setFileError(undefined); run.reset(); } };

  const read = async (file?: File) => {
    setRows(null); setFileError(undefined); setResult(null);
    if (!file) return;
    try {
      const r = await readLeadFile(file);
      if (r.missing.length) setFileError(`No ${r.missing.join(' or ')} column found. Name the columns “Name” and “Phone” (Meta’s own export already works).`);
      else if (!r.rows.length) setFileError('The file has no rows under its header.');
      else if (r.rows.length > 2000) setFileError(`The file has ${formatCount(r.rows.length)} rows. Import at most 2,000 at a time.`);
      else setRows(r.rows);
    } catch (e) { setFileError(e instanceof Error ? e.message : 'Couldn’t read this file'); }
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent title="Import leads from a file" size="lg"
        description="CSV or Excel, a Google Sheet (File, then Download), or Meta’s Leads Center export. A number you already have is added to that lead’s history, never copied."
        footer={result ? <DialogClose asChild><Button>Done</Button></DialogClose> : <><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
          <Button disabled={!rows || !source} loading={run.isPending} onClick={() => rows && run.mutate({ sourceId: source, rows }, { onSuccess: setResult })}>
            {rows ? `Import ${formatCount(rows.length)} leads` : 'Import'}</Button></>}>
        {result ? (
          <div className="space-y-3 text-sm text-fg" role="status">
            <p><strong>{formatCount(result.created)}</strong> new leads added, <strong>{formatCount(result.duplicate)}</strong> already in the FMS (noted on their history).</p>
            {result.invalid > 0 && <p className="rounded-md border border-warning-border bg-warning-subtle p-3">
              {formatCount(result.invalid)} rows skipped: they need a name and a 10-digit Indian mobile, or a number with its country code. Rows {result.invalidRows.join(', ')}{result.invalid > result.invalidRows.length ? ' and more' : ''} (counting from the first row under the header).</p>}
          </div>
        ) : sources.length === 0 ? (
          <p className="text-sm text-fg-secondary">Connect a source first (for example Meta Ads) with “Connect a source”. Imported leads are counted under it.</p>
        ) : (
          <div className="flex flex-col gap-4">
            <FormError message={run.error?.message} />
            <FormField label="Source for these leads">{(a) => (
              <Select {...a} value={source} onChange={(e) => setSourceId(e.target.value)}>{sources.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>)}</FormField>
            <FormField label="File" error={fileError} hint="Columns are found by their header: name (or first and last name), phone, and optionally email, project, message.">
              {(a) => <Input {...a} type="file" accept=".csv,.tsv,.txt,.xlsx" onChange={(e) => read(e.target.files?.[0])} />}
            </FormField>
            {rows && (
              <div className="overflow-x-auto rounded-md border border-subtle" tabIndex={0} role="region" aria-label="First rows of the file">
                <table className="w-full text-sm">
                  <caption className="p-2 text-left text-xs text-fg-muted">{formatCount(rows.length)} rows found. The first {Math.min(5, rows.length)}:</caption>
                  <thead><tr className="border-b border-default text-left text-xs text-fg-muted">{['Name', 'Phone', 'Email', 'Project'].map((h) => <th key={h} scope="col" className="px-2 py-1.5 font-semibold">{h}</th>)}</tr></thead>
                  <tbody>{rows.slice(0, 5).map((r, i) => (
                    <tr key={i} className="border-b border-subtle last:border-0">{[r.name, r.phone, r.email, r.project].map((v, j) => <td key={j} className="px-2 py-1.5 text-fg-secondary">{v ?? '—'}</td>)}</tr>
                  ))}</tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
