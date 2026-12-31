import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ColumnDef } from '@tanstack/react-table';
import { DataTable } from './data-table';

type Row = { id: string; name: string };
const rows = (n: number, from = 0) => Array.from({ length: n }, (_, i) => ({ id: String(from + i), name: `Lead ${from + i}` }));
const columns: ColumnDef<Row, unknown>[] = [{ id: 'name', header: 'Name', accessorKey: 'name' }];
const table = (data: Row[]) => <DataTable data={data} columns={columns} caption="Leads" getRowId={(r) => r.id} renderCard={(r) => r.name} />;

describe('DataTable on a list that reloads itself', () => {
  it('keeps the page when a row arrives, and steps back when the page no longer exists', async () => {
    const { rerender } = render(table(rows(20)));
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText(/Page 2 of 3/)).toBeTruthy();
    rerender(table([...rows(1, 100), ...rows(20)]));
    expect(screen.getByText(/Page 2 of 3/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Next page' }));
    expect(screen.getByText(/Page 3 of 3/)).toBeTruthy();
    rerender(table(rows(10)));
    expect(await screen.findByText(/Page 2 of 2/)).toBeTruthy();
    expect(screen.getAllByText('Lead 9').length).toBeGreaterThan(0);
  });

  it('keeps its checkboxes in place, so a click in progress or keyboard focus is not lost', () => {
    const list = (data: Row[]) => <DataTable data={data} columns={columns} caption="Leads" selectable getRowId={(r) => r.id} renderCard={(r) => r.name} />;
    const { rerender } = render(list(rows(1)));
    const all = screen.getByLabelText('Select all rows on this page');
    const row = screen.getAllByLabelText('Select row')[0];
    all.focus();
    rerender(list(rows(2)));
    expect(all).toHaveFocus();
    expect(row).toBeInTheDocument();
  });
});

describe('DataTable that scrolls instead of paging', () => {
  it('draws more rows as the reader nears the end, until every row is there', () => {
    render(<DataTable data={rows(120)} columns={columns} caption="Leads" scroll getRowId={(r) => r.id} renderCard={(r) => r.name} />);
    const box = screen.getByRole('table').parentElement!.parentElement!;
    const shown = () => screen.getAllByRole('row').length - 1;
    expect(shown()).toBe(50);
    fireEvent.scroll(box); fireEvent.scroll(box);
    expect(shown()).toBeGreaterThanOrEqual(120);
    fireEvent.scroll(box);
    expect(screen.getByRole('button', { name: 'Back to top' })).toBeInTheDocument();
  });
});
