import { useMemo, useState } from 'react';
import type { ColumnDef } from '@tanstack/react-table';
import { UserPlus, Users } from '@/components/ui/icons';
import { useBusinesses, useUsers } from '@/data/queries';
import type { Role, User } from '@/data/types';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SearchField } from '@/components/ui/input';
import { Segmented } from '@/components/ui/controls';
import { DataTable } from '@/components/ui/data-table';
import { Avatar, EmptyState, ErrorState, toast } from '@/components/ui/feedback';
import { PageHeader } from '@/components/ui/page-header';
import { MfaPill, RoleBadge, UserStatusPill } from '@/components/domain/PlatformPills';

const ROLE_HELP: { role: Role; can: string }[] = [
  { role: 'super_admin', can: 'Owns the platform: businesses, billing, integrations, settings' },
  { role: 'business_admin', can: 'Runs one business: projects, team, automations' },
  { role: 'sales_manager', can: 'Assigns leads, sees the whole team’s pipeline' },
  { role: 'sales_executive', can: 'Works their own leads, calls and site visits' },
];

export function UsersPage() {
  const q = useUsers();
  const biz = useBusinesses();
  const [search, setSearch] = useState('');
  const [role, setRole] = useState<Role | 'all'>('all');
  const bizName = (id: string | null) => (id ? biz.data?.find((b) => b.id === id)?.name ?? '—' : 'Platform');
  const rows = useMemo(() => (q.data ?? []).filter((u) => (role === 'all' || u.role === role) && (u.name + u.email).toLowerCase().includes(search.trim().toLowerCase())), [q.data, role, search]);
  const columns: ColumnDef<User, unknown>[] = [
    { id: 'name', header: 'User', accessorKey: 'name', cell: ({ row: { original: u } }) => <span className="flex items-center gap-3"><Avatar name={u.name} size="sm" /><span><span className="block font-semibold text-fg">{u.name}</span><span className="block text-xs text-fg-muted">{u.email}</span></span></span> },
    { id: 'role', header: 'Role', accessorKey: 'role', cell: ({ row: { original: u } }) => <RoleBadge role={u.role} /> },
    { id: 'business', header: 'Business', accessorFn: (u) => bizName(u.businessId), cell: ({ getValue }) => <span className="text-fg-secondary">{getValue() as string}</span> },
    { id: 'mfa', header: 'Security', accessorKey: 'mfaEnabled', cell: ({ row: { original: u } }) => <MfaPill on={u.mfaEnabled} /> },
    { id: 'status', header: 'Status', accessorKey: 'status', cell: ({ row: { original: u } }) => <UserStatusPill status={u.status} /> },
    { id: 'last', header: 'Last active', accessorKey: 'lastActive', enableSorting: false, cell: ({ getValue }) => <span className="whitespace-nowrap text-fg-secondary">{getValue() as string}</span> },
  ];

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Users & roles" description="Everyone with access to the platform, across all businesses."
        actions={<Button onClick={() => toast({ tone: 'info', title: 'Invite user (simulated)', body: 'Each business invites its own people from Team. A platform-wide invite comes with the build phase.' })}><UserPlus />Invite user</Button>} />
      <ul className="grid grid-cols-4 gap-3 max-xl:grid-cols-2 max-sm:grid-cols-1" aria-label="What each role can do">
        {ROLE_HELP.map((r) => <li key={r.role} className="rounded-lg border border-default bg-surface p-3.5"><RoleBadge role={r.role} /><p className="mt-2 text-xs text-fg-secondary">{r.can}</p></li>)}
      </ul>
      <Card>
        <div className="flex flex-wrap items-center gap-3 border-b border-subtle p-4">
          <SearchField aria-label="Search users" placeholder="Search name or email" value={search} onChange={(e) => setSearch(e.target.value)} className="w-full max-w-xs max-md:max-w-none" />
          <div className="min-w-0 max-w-full">
            <Segmented label="Filter by role" value={role} onChange={setRole} options={[{ value: 'all', label: 'All' }, { value: 'super_admin', label: 'Super Admin' }, { value: 'business_admin', label: 'Business admins' }, { value: 'sales_manager', label: 'Managers' }, { value: 'sales_executive', label: 'Executives' }]} />
          </div>
        </div>
        {q.isError ? <div className="p-4"><ErrorState body={q.error.message} onRetry={() => q.refetch()} /></div> : (
          <DataTable data={rows} loading={q.isPending} columns={columns} caption="Users" getRowId={(u) => u.id} pageSize={10}
            empty={<EmptyState icon={<Users />} title="No users match" />}
            renderCard={(u) => (
              <span className="flex items-start gap-3"><Avatar name={u.name} size="sm" className="mt-0.5" />
                <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-fg">{u.name}</span><span className="block truncate text-xs text-fg-muted">{u.email} · {bizName(u.businessId)}</span>
                  <span className="mt-1.5 flex flex-wrap gap-1.5"><RoleBadge role={u.role} /><MfaPill on={u.mfaEnabled} /><UserStatusPill status={u.status} /></span></span></span>
            )} />
        )}
      </Card>
    </div>
  );
}
