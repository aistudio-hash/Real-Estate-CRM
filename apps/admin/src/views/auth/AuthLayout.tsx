import type { ReactNode } from 'react';
import { Link } from '@/lib/router';
import { Bot, Building2, ShieldCheck } from 'lucide-react';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { env } from '@/lib/env';

/** Split layout: brand panel from 1024 px, single centred column on tablet and phone. */
export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="relative hidden overflow-hidden bg-[#0a3d33] p-10 text-white lg:flex lg:flex-col">
        <div className="relative flex items-center gap-2.5">
          <span className="grid size-9 place-items-center rounded-md bg-white text-base font-semibold text-[#0a3d33]">F</span>
          <span className="text-md font-semibold">FMS</span>
        </div>
        <div className="relative mt-auto max-w-md">
          <p className="text-2xl font-medium leading-tight tracking-tight">Every enquiry qualified, every site visit on time.</p>
          <ul className="mt-8 space-y-4 text-sm text-white/85">
            <li className="flex gap-3"><Bot className="size-5 shrink-0 text-[#7ee0c6]" aria-hidden />AI calls new leads in Hindi, English, Marathi and Gujarati.</li>
            <li className="flex gap-3"><Building2 className="size-5 shrink-0 text-[#7ee0c6]" aria-hidden />One workspace for every project, tower and unit.</li>
            <li className="flex gap-3"><ShieldCheck className="size-5 shrink-0 text-[#7ee0c6]" aria-hidden />Your platform, your data — owned by you.</li>
          </ul>
        </div>
        <p className="relative mt-10 text-xs text-white/60">{env.data === 'api' ? 'Secure sign-in · two-step verification for admins' : 'Prototype · demo data only · sign-in is simulated'}</p>
      </aside>
      <main id="main" className="flex flex-col px-5 py-8 sm:px-10">
        <div className="flex items-center justify-between lg:justify-end">
          <Link to="/login" className="flex items-center gap-2 lg:hidden"><span className="grid size-8 place-items-center rounded-md bg-accent text-sm font-semibold text-on-accent">F</span><span className="font-semibold">FMS</span></Link>
          {env.data !== 'api' && <SimulatedBadge label="Simulated sign-in" />}
        </div>
        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">
          <h1 className="text-xl font-semibold tracking-tight text-fg">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-fg-secondary">{subtitle}</p>}
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-6 text-sm text-fg-secondary">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
