/** The admin's list of flats from Excel or CSV. The file is read in the browser and shown before anything is saved. */
import { useState } from 'react';
import { useFlatChange } from '@/data/queries';
import { readTable } from '@/data/importFile';
import { readFlatRows } from '@/data/flats';
import type { FlatRow } from '@/data/schemas';
import type { ID } from '@/data/types';
import { formatCount, formatINR } from '@/lib/format';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { DialogClose, DialogContent } from '@/components/ui/overlay';

const flatsOf = (n: number) => `${formatCount(n)} ${n === 1 ? 'flat' : 'flats'}`;

export function FlatListDialog({ projectId, projectName, onDone }: { projectId: ID; projectName: string; onDone: () => void }) {
  const [list, setList] = useState<{ rows: FlatRow[]; bad: { row: number; why: string }[] } | null>(null);
  const [fileError, setFileError] = useState<string>();
  const run = useFlatChange((flats, rows: FlatRow[]) => flats.importList(projectId, rows));

  const read = async (file?: File) => {
    setList(null); setFileError(undefined); run.reset();
    if (!file) return;
    try {
      const r = readFlatRows(await readTable(file));
      if (r.missing.length) setFileError(`No ${r.missing.join(', ')} column found. Name the columns “Flat no”, “Type”, “Carpet area” and “Price”.`);
      else if (!r.rows.length && !r.bad.length) setFileError('The file has no flats under its header.');
      else if (r.rows.length > 2000) setFileError(`The file has ${flatsOf(r.rows.length)}. Upload at most 2,000 at a time.`);
      else setList(r);
    } catch (e) { setFileError(e instanceof Error ? e.message : 'Couldn’t read this file'); }
  };
  const save = () => list && run.mutate(list.rows, { onSuccess: (r) => {
    toast({ tone: 'success', title: 'Flat list saved', body: `${flatsOf(r.added)} added, ${flatsOf(r.updated)} updated` }); onDone();
  } });

  return (
    <DialogContent title={`Flat list of ${projectName}`} size="lg" description="Excel or CSV, one row per flat. Upload it again whenever prices change: bookings and holds stay as they are."
      footer={<><DialogClose asChild><Button variant="secondary">Cancel</Button></DialogClose>
        <Button disabled={!list?.rows.length} loading={run.isPending} onClick={save}>{list?.rows.length ? `Save ${flatsOf(list.rows.length)}` : 'Save'}</Button></>}>
      <div className="flex flex-col gap-4">
        <FormError message={run.error?.message} />
        <FormField label="File" error={fileError} hint="Needed columns: Flat no, Type, Carpet area, Price. You can also have Tower, Floor, Facing and Status (Free or Sold).">
          {(a) => <Input {...a} type="file" accept=".csv,.tsv,.txt,.xlsx" onChange={(e) => read(e.target.files?.[0])} />}
        </FormField>
        {!!list?.bad.length && <div role="alert" className="rounded-md border border-warning-border bg-warning-subtle p-3 text-sm text-fg">
          <p className="font-semibold">{formatCount(list.bad.length)} {list.bad.length === 1 ? 'row is' : 'rows are'} left out</p>
          <ul className="mt-1 list-disc pl-5 text-fg-secondary">{list.bad.slice(0, 8).map((b) => <li key={b.row}>Row {b.row}: {b.why}</li>)}{list.bad.length > 8 && <li>and {formatCount(list.bad.length - 8)} more</li>}</ul>
        </div>}
        {!!list?.rows.length && (
          <div className="overflow-x-auto rounded-md border border-subtle" tabIndex={0} role="region" aria-label="First flats of the file">
            <table className="w-full text-sm">
              <caption className="p-2 text-left text-xs text-fg-muted">{flatsOf(list.rows.length)} found. The first {Math.min(5, list.rows.length)}, as they will be saved:</caption>
              <thead><tr className="border-b border-default text-left text-xs text-fg-muted">{['Tower', 'Flat no', 'Floor', 'Type', 'Carpet area', 'Price', 'Status'].map((h) => <th key={h} scope="col" className="whitespace-nowrap px-2 py-1.5 font-semibold">{h}</th>)}</tr></thead>
              <tbody>{list.rows.slice(0, 5).map((r) => (
                <tr key={`${r.tower}|${r.unitNo}`} className="border-b border-subtle last:border-0">{[r.tower || '—', r.unitNo, r.floor === 0 ? 'Ground' : r.floor, r.configuration, `${formatCount(r.carpetSqft)} sq ft`, formatINR(r.price), r.sold === undefined ? '—' : r.sold ? 'Sold' : 'Free'].map((v, j) => <td key={j} className="whitespace-nowrap px-2 py-1.5 text-fg-secondary">{v}</td>)}</tr>
              ))}</tbody>
            </table>
          </div>
        )}
      </div>
    </DialogContent>
  );
}
