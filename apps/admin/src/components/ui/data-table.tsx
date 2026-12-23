/**
 * DataTable — TanStack Table v8 with sorting, row selection and pagination.
 * ≥ md: a real <table>. < md: the same rows rendered as stacked cards (renderCard),
 * so phones never scroll a wide table sideways.
 */
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  flexRender, getCoreRowModel, getPaginationRowModel, getSortedRowModel, useReactTable,
  type ColumnDef, type Row, type RowSelectionState, type SortingState,
} from '@tanstack/react-table';
import { ArrowDown, ArrowUp, ChevronsUpDown } from 'lucide-react';
import { cn } from '@/lib/cn';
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
  empty?: ReactNode;
  onSelectionChange?: (ids: string[]) => void;
}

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

export function DataTable<T>({ data, columns, caption, getRowId, renderCard, onRowClick, selectedId, selectable, loading, pageSize = 8, empty, onSelectionChange }: DataTableProps<T>) {
  const [sorting, setSorting] = useState<SortingState>([]);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const table = useReactTable({
    data, columns: selectable ? [selectCol as ColumnDef<T, unknown>, ...columns] : columns, getRowId: (r) => getRowId(r),
    state: { sorting, rowSelection },
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getPaginationRowModel: getPaginationRowModel(),
    initialState: { pagination: { pageSize } },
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
  const activate = (row: Row<T>) => onRowClick?.(row.original, table.getPrePaginationRowModel().rows.map(r => r.id));

  if (loading) {
    return <div className="space-y-2 p-4" aria-busy="true" aria-label="Loading">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-12" />)}</div>;
  }
  if (!data.length) return <>{empty ?? <EmptyState title="Nothing here yet" />}</>;

  return (
    <div>
      {/* Table: tablet and up */}
      <div className="overflow-x-auto max-md:hidden">
        <table className="w-full border-collapse text-sm">
          <caption className="sr-only">{caption}</caption>
          <thead>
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
      {table.getPageCount() > 1 && (
        <div className="border-t border-subtle px-5 py-3 max-sm:px-4">
          <Pagination page={table.getState().pagination.pageIndex} pageCount={table.getPageCount()} onPage={table.setPageIndex} total={data.length} label="leads" />
        </div>
      )}
    </div>
  );
}
