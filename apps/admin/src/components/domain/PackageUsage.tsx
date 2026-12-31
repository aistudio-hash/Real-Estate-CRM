/** What is left of a package, with a bar for each count. Used by the client's Plan & usage page and by the Super Admin's billing tab. */
import { leftOf, POTS, runningLow, type ClientPackage, type Pot, type Renewal, type Usage } from '@fms/shared/billing';
import { cn } from '@/lib/cn';
import { formatCount, formatDue, formatINR } from '@/lib/format';
import { Badge } from '@/components/ui/badge';

const POT_KEYS = Object.keys(POTS) as Pot[];
export const inUnit = (pot: Pot, n: number) => (pot === 'calls' ? formatINR(n, { compact: false }) : formatCount(n));
const daysText = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

export function RenewalPill({ renewal: r }: { renewal: Renewal }) {
  if (r.state === 'ended') return <Badge tone="error">Ended {daysText(r.days)} ago</Badge>;
  if (r.state === 'soon') return <Badge tone="warning">{r.days ? `Ends in ${daysText(r.days)}` : 'Ends today'}</Badge>;
  return <Badge tone="success">Active</Badge>;
}

export function UsageBars({ usage }: { usage: Record<Pot, Usage> }) {
  return (
    <ul className="flex flex-col gap-5">
      {POT_KEYS.map((pot) => {
        // For pages, needing one more is an add-on, not running out.
        const u = usage[pot], low = pot !== 'pages' && runningLow(u);
        return (
          <li key={pot}>
            <p className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 text-sm">
              <span className="font-semibold text-fg">{POTS[pot].label}{low && <Badge tone="warning" className="ml-2">Running low</Badge>}</span>
              <span className="tabular text-fg-secondary">{u.seconds !== undefined ? 'Not counted yet' : `${inUnit(pot, leftOf(u))} left`}</span>
            </p>
            <span className="mt-1.5 block h-2 overflow-hidden rounded-full bg-sunken" aria-hidden>
              <span className={cn('block h-full rounded-full', low ? 'bg-warning' : 'bg-[var(--fms-chart-1)]')} style={{ width: `${u.included ? Math.min(100, (u.used / u.included) * 100) : 0}%` }} />
            </span>
            <p className="mt-1 text-xs text-fg-muted">{u.seconds !== undefined ? `${inUnit(pot, u.included)} in the package` : `${inUnit(pot, Math.min(u.used, u.included))} of ${inUnit(pot, u.included)} in the package used`}{u.extra > 0 && ` · plus ${inUnit(pot, u.extra)} from recharges`}</p>
            {!!u.over && <p className="mt-1 text-xs font-semibold text-warning">{inUnit(pot, u.over)} above the package. The next recharge covers this first.</p>}
            {u.seconds !== undefined && <p className="mt-1 text-xs text-fg-muted">{formatCount(Math.round(u.seconds / 60))} minutes of AI calls so far. They do not come out of the credit yet.</p>}
          </li>
        );
      })}
    </ul>
  );
}

export const PackageFacts = ({ p }: { p: Pick<ClientPackage, 'startsOn' | 'endsOn' | 'users' | 'crocodialUsers' | 'nextStartsOn'> }) => (
  <div className="flex flex-col gap-4"><dl className="grid grid-cols-4 gap-x-6 gap-y-4 text-sm max-md:grid-cols-2">
    {([['Started', formatDue(p.startsOn)], ['Ends', formatDue(p.endsOn)], ['Users', `${p.users.used} of ${p.users.included}`], ['Crocodial calling users', `${p.crocodialUsers.used} of ${p.crocodialUsers.included}`]] as const)
      .map(([k, v]) => <div key={k}><dt className="text-xs text-fg-muted">{k}</dt><dd className="tabular mt-0.5 font-semibold text-fg">{v}</dd></div>)}
  </dl>
  {p.nextStartsOn && <p className="text-sm text-fg-secondary">Already renewed. The next month starts on {formatDue(p.nextStartsOn)}, and the messages and calling credit start again that day.</p>}</div>
);
