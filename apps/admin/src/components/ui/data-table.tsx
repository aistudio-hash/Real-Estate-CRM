/**
 * DataTable — TanStack Table v8 with sorting, row selection and pagination.
 * ≥ md: a real <table>. < md: the same rows rendered as stacked cards (renderCard),
 * so phones never scroll a wide table sideways.
 * scroll: instead of pages, the rows scroll inside a box of about one page's height, with a Scroll down button under it.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable,
  type ColumnDef, type Row, type RowSelectionState, type SortingState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './button';
import { Checkbox } from './controls';
import { EmptyState, Pagination, Skeleton } from './feedback';

export interface DataTableProps<T> {
  data: T[];
  columns: ColumnDef<T, unknown>[];
  caption: string;
  getRowId: (row: T) => string;
  renderCard: (row: T) => ReactNode;
  onRowClick?: (row: T, orderedIds: string[]) => void;
  selectedId?: string;
  selectable?: boolean;
  loading?: boolean;
  pageSize?: number;
  scroll?: boolean;
  empty?: ReactNode;
  onSelectionChange?: (ids: string[]) => void;
}

/** Rows drawn at a time in a scrolling table; more are added near the end, so a list of thousands opens fast. */
const CHUNK = 50;

// Outside the component: a header or cell rebuilt on each render is a new component to React, so every render replaced the
// checkboxes, dropping keyboard focus and any click in progress.
const selectCol: ColumnDef<unknown, unknown> = {
  id: '_select', enableSorting: false, size: 44,
  header: ({ table }) => (
    <Checkbox aria-label="Select all rows on this page"
      checked={table.getIsAllPageRowsSelected() ? true : table.getIsSomePageRowsSelected() ? 'indeterminate' : false}
      onCheckedChange={(v) => table.toggleAllPageRowsSelected(!!v)} />
  ),
  cell: ({ row }) => (
    <Checkbox aria-label="Select row" checked={row.getIsSelected()} onClick={(e) => e.stopPropagation()}
      onCheckedChange={(v) => row.toggleSelected(!!v)} />
  ),
};

export function DataTable<T>({ data, columns, caption, getRowId, renderCard, onRowClick, selectedId, selectable, loading, pageSize = 8, scroll, empty, onSelectionChange }: DataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const table = useReactTable({
    data, columns: selectable ? [selectCol as ColumnDef<T, unknown>, ...columns] : columns, getRowId: (r) => getRowId(r),
    state: { sorting, rowSelection },
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize: scroll ? CHUNK : pageSize } },
    // A list that reloads itself must not throw the reader back to page 1 (filters remount the table instead).
    autoResetPageIndex: false,
  });
  // ...but if the list shrank past the current page, show its last page rather than an empty one.
  const pageCount = table.getPageCount();
  const pageIndex = table.getState().pagination.pageIndex;
  useEffect(() => { if (pageCount > 0 && pageIndex >= pageCount) table.setPageIndex(pageCount - 1); }, [pageCount, pageIndex, table]);
  // Notify after commit (never from inside a state updater) so parents can safely set state.
  const notify = useRef(onSelectionChange);
  notify.current = onSelectionChange;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    notify.current?.(Object.keys(rowSelection).filter((k) => rowSelection[k]));
  }, [rowSelection]);
  const rows = table.getRowModel().rows;
  const boxed = !!scroll && data.length > pageSize;
  const box = useRef<HTMLDivElement>(null);
  const [atEnd, setAtEnd] = useState(false);
  const onScroll = () => {
    const el = box.current; if (!el) return;
    const left = el.scrollHeight - el.clientHeight - el.scrollTop;
    const more = rows.length < data.length;
    if (more && left < 600) table.setPageSize(rows.length + CHUNK);
    setAtEnd(!more && left < 4);
  };
  const glide = () => {
    const el = box.current; if (!el) return;
    const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (atEnd) el.scrollTo({ top: 0, behavior }); else el.scrollBy({ top: el.clientHeight * 0.8, behavior });
  };
  const activate = (row: Row<T>) => onRowClick?.(row.original, table.getPrePaginationRowModel().rows.map(r => r.id));

  if (loading) {
    return <div className="space-y-2 p-4" aria-busy="true" aria-label="Loading">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>;
  }
  if (!data.length) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>;

  return (
    <div>
     <div ref={box} onScroll={boxed ? onScroll : undefined}
       className={cn(boxed && 'max-h-[55dvh] overflow-auto overscroll-contain md:max-h-[32rem] [scrollbar-color:var(--fms-border-strong)_transparent] [scrollbar-width:thin]')}>
      {/* Table: tablet and up */}
      <div className={cn('max-md:hidden', !boxed && 'overflow-x-auto')}>
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead className={cn(boxed && 'sticky top-0 z-10 shadow-[0_1px_0_var(--fms-border)]')}>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id} className="border-b border-default">
                {hg.headers.map((h) => {
                  const sort = h.column.getIsSorted();
                  return (
                    <th key={h.id} scope="col" style={{ width: h.column.columnDef.size !== 150 ? h.column.columnDef.size : undefined }}
                      aria-sort={sort === 'asc' ? 'ascending' : sort === 'desc' ? 'descending' : undefined}
                      className="h-10 whitespace-nowrap px-4 text-left text-xs font-semibold text-fg-muted first:pl-5 last:pr-5">
                      {h.isPlaceholder ? null : h.column.getCanSort() ? (
                        <button onClick={h.column.getToggleSortingHandler()} className="-mx-1 inline-flex items-center gap-1 rounded-sm px-1 hover:text-fg">
                          {flexRender(h.column.columnDef.header, h.getContext())}
                          {sort === 'asc' ? <ArrowUp className="size-3.5" /> : sort === 'desc' ? <ArrowDown className="size-3.5" /> : <ChevronsUpDown className="size-3.5 opacity-50" />}
                        </button>
                      ) : flexRender(h.column.columnDef.header, h.getContext())}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} onClick={() => activate(row)} aria-selected={row.id === selectedId || row.getIsSelected() || undefined}
                className={cn('border-b border-subtle transition-colors transition-fms last:border-0', onRowClick && 'cursor-pointer hover:bg-hover', (row.id === selectedId || row.getIsSelected()) && 'bg-selected')}>
                {row.getVisibleCells().map((c, i) => (
                  <td key={c.id} className="h-13 px-4 align-middle first:pl-5 last:pr-5">
                    {/* First data cell carries a real button so rows are keyboard-reachable without making <tr> focusable. */}
                    {i === (selectable ? 1 : 0) && onRowClick ? (
                      <button className="text-left outline-offset-4" onClick={(e) => { e.stopPropagation(); activate(row); }}>
                        {flexRender(c.column.columnDef.cell, c.getContext())}
                      </button>
                    ) : flexRender(c.column.columnDef.cell, c.getContext())}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {/* Cards: phones */}
      <ul className="divide-y divide-subtle md:hidden" aria-label={caption}>
        {rows.map((row) => (
          <li key={row.id} className={cn('flex items-start', (row.id === selectedId || row.getIsSelected()) && 'bg-selected')}>
            {selectable && (
              <span className="grid min-h-[var(--fms-touch-target)] place-items-center pl-4 pt-2.5 self-start">
                <Checkbox className="size-6" aria-label={`Select ${caption.toLowerCase()} row`} checked={row.getIsSelected()} onCheckedChange={(v) => row.toggleSelected(!!v)} />
              </span>
            )}
            <button onClick={() => activate(row)} className="block min-w-0 flex-1 px-4 py-3.5 text-left hover:bg-hover">
              {renderCard(row.original)}
            </button>
          </li>
        ))}
      </ul>
     </div>
      {boxed && (
        <div className="flex items-center justify-between gap-3 border-t border-subtle px-5 py-3 text-sm text-fg-muted max-sm:px-4">
          <span className="tabular">{data.length.toLocaleString('en-IN')} {caption.toLowerCase()}</span>
          <Button variant="secondary" size="sm" onClick={glide}>{atEnd ? <>Back to top<ArrowUp /></> : <>Scroll down<ArrowDown /></>}</Button>
        </div>
      )}
      {!scroll && table.getPageCount() > 1 && (
        <div className="border-t border-subtle px-5 py-3 max-sm:px-4">
          <Pagination page={table.getState().pagination.pageIndex} pageCount={table.getPageCount()} onPage={table.setPageIndex} total={data.length} label="leads" />
        </div>
      )}
    </div>
  );
}
