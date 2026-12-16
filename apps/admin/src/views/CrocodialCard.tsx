/**
 * Crocodial, the staff calling app (real data, business admin only). The admin pastes the Outbound API token once; the
 * database then copies calls, recordings, remarks and follow-ups onto each lead every 10 minutes. The token is never shown again.
 */
import { useState } from 'react';
import { PhoneCall } from '@/components/ui/icons';
import { useConnectCrocodial, useCrocodial, useDisconnectCrocodial, useMatchCrocodialStaff, useTeam } from '@/data/queries';
import { formatWhen } from '@/lib/format';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { ErrorState, toast } from '@/components/ui/feedback';
import { FormError, FormField } from '@/components/ui/form';
import { Input, Select } from '@/components/ui/input';

export function CrocodialCard() {
  const q = useCrocodial();
  const team = useTeam();
  const [token, setToken] = useState('');
  const [replacing, setReplacing] = useState(false);
  const connect = useConnectCrocodial();
  const disconnect = useDisconnectCrocodial();
  const match = useMatchCrocodialStaff();
  const s = q.data;

  const tokenForm = (
    <form className="flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); connect.mutate(token.trim(), {
      onSuccess: () => { setToken(''); setReplacing(false); toast({ tone: 'success', title: 'Crocodial connected', body: 'The first sync starts within a minute.' }); } }); }}>
      <FormError message={connect.error?.message} />
      <FormField label="Outbound API token" hint="In Crocodial, open Setup, then Outbound API. Leave “Allow changes” off: the FMS only reads.">
        {(a) => <Input {...a} type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} />}
      </FormField>
      <div className="flex gap-2">
        <Button type="submit" loading={connect.isPending} disabled={token.trim().length < 10}>{s?.connected ? 'Save new token' : 'Connect'}</Button>
        {replacing && <Button type="button" variant="secondary" onClick={() => setReplacing(false)}>Cancel</Button>}
      </div>
    </form>
  );

  return (
    <Card>
      <CardHeader title={<span className="flex items-center gap-2"><PhoneCall className="size-4 text-fg-muted" aria-hidden />Crocodial staff calls</span>}
        description="Copies your team’s calls, recordings, remarks and follow-ups from Crocodial onto each lead every 10 minutes. Nothing is sent back to Crocodial."
        action={s?.connected && <Badge tone="success">Connected</Badge>} />
      <div className="flex flex-col gap-4 p-4 pt-0">
        {q.isError ? <ErrorState body={q.error.message} onRetry={() => q.refetch()} /> : !s ? null : !s.connected ? tokenForm : (
          <>
            <p className="text-sm text-fg-secondary">
              {s.lastSyncedAt ? `Last synced ${formatWhen(s.lastSyncedAt)}` : 'First sync in progress. It can take a few minutes.'}
              {s.syncing && s.lastSyncedAt && ' · syncing now'}
            </p>
            {s.lastError && <p role="alert" className="rounded-md border border-warning-border bg-warning-subtle p-3 text-sm text-fg">{s.lastError}</p>}
            {replacing ? tokenForm : (
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setReplacing(true)}>Replace token</Button>
                <Button variant="ghost" loading={disconnect.isPending} onClick={() => disconnect.mutate(undefined, {
                  onSuccess: () => toast({ tone: 'success', title: 'Crocodial disconnected', body: 'The token is deleted. Calls already copied stay on the leads.' }),
                  onError: (err) => toast({ tone: 'error', title: 'Couldn’t disconnect', body: err.message }) })}>Disconnect</Button>
              </div>
            )}
            {s.staff.length > 0 && (
              <div>
                <p className="mb-1 text-sm font-semibold text-fg">Crocodial staff</p>
                <p className="mb-3 text-xs text-fg-muted">Matched by e-mail where possible. Calls by someone not matched still show their Crocodial name.</p>
                <ul className="flex flex-col divide-y divide-subtle rounded-md border border-subtle">
                  {s.staff.map((m) => (
                    <li key={m.employeeId} className="flex items-center justify-between gap-3 p-3 max-sm:flex-col max-sm:items-stretch">
                      <span className="min-w-0"><span className="block font-medium text-fg">{m.name}</span>
                        <span className="block truncate text-xs text-fg-muted">{m.email ?? 'No e-mail in Crocodial'}</span></span>
                      <Select aria-label={`FMS person for ${m.name}`} className="w-56 max-sm:w-full" value={m.profileId ?? ''} disabled={match.isPending}
                        onChange={(e) => match.mutate({ employeeId: m.employeeId, profileId: e.target.value || null },
                          { onError: (err) => toast({ tone: 'error', title: 'Couldn’t save the match', body: err.message }) })}>
                        <option value="">Not matched</option>
                        {(team.data ?? []).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                      </Select>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </div>
    </Card>
  );
}
