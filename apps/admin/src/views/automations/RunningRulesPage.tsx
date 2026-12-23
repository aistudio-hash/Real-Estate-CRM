/**
 * Real-data Automations: the rules that already run by themselves today, each with where to change or see it.
 */
import { ArrowRight, Copy, Repeat, Share2 } from 'lucide-react';
import { PhoneCall, Workflow, type IconComponent } from '@/components/ui/icons';
import { Link } from '@/lib/router';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { PageHeader } from '@/components/ui/page-header';
import { useWorkspace } from '@/components/shell/useWorkspace';

type Rule = { name: string; Icon: IconComponent; when: string; does: string; to: string; link: string };

const RULES: Rule[] = [
  { name: 'Share new leads', Icon: Share2, when: 'A lead arrives from a connected source', does: 'With “take turns”, gives it to the sales executive with the fewest open leads, under the limit you set.',
    to: '/team', link: 'Change on Team' },
  { name: 'Spot repeat enquiries', Icon: Copy, when: 'Someone with a known phone number enquires again', does: 'Adds the enquiry to the existing lead’s history instead of making a second lead.',
    to: '/sources', link: 'See Lead sources' },
  { name: 'Copy staff calls from Crocodial', Icon: PhoneCall, when: 'Every 10 minutes, once Crocodial is connected', does: 'Puts each staff call, recording, remark and follow-up on the lead with that number.',
    to: '/sources', link: 'Connect on Lead sources' },
  { name: 'Move leads through the follow-up cycle', Icon: Repeat, when: 'Every minute', does: 'Sends each day’s WhatsApp and e-mail, moves leads whose stage moved on, and closes leads marked “Not a fit” or silent three days after Day 21.',
    to: '/follow-ups', link: 'Open Follow-up cycle' },
];

export function RunningRulesPage() {
  const { nav, secondary } = useWorkspace();
  // No link to a page that this person's menu does not offer.
  const offered = (to: string) => [...nav, ...secondary].some((p) => p.to === to);
  return (
    <div className="fms-page">
      <PageHeader title="Automations" description="The rules that already run for you." />
      <ul className="grid gap-4 md:grid-cols-2">
        {RULES.map((r) => (
          <li key={r.name}>
            <Card className="flex h-full flex-col gap-3 p-5 max-sm:p-4">
              <div className="flex items-start justify-between gap-3">
                <span className="grid size-10 place-items-center rounded-md bg-sunken text-fg-secondary"><r.Icon className="size-5" aria-hidden /></span>
                <Badge tone="success"><Workflow aria-hidden />On its own</Badge>
              </div>
              <h3 className="text-md font-semibold text-fg">{r.name}</h3>
              <dl className="flex flex-col gap-2 text-sm">
                <div><dt className="text-xs text-fg-muted">When</dt><dd className="text-fg">{r.when}</dd></div>
                <div><dt className="text-xs text-fg-muted">What it does</dt><dd className="text-fg-secondary">{r.does}</dd></div>
              </dl>
              {offered(r.to) && <div className="mt-auto border-t border-subtle pt-3">
                <Link to={r.to} className={buttonVariants({ variant: 'secondary', size: 'sm' })}>{r.link}<ArrowRight /></Link>
              </div>}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
