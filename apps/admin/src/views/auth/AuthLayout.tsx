import type { ReactNode } from 'react';
import { Link } from '@/lib/router';
import { Architecture, BrandMark } from '@/components/ui/Architecture';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { env } from '@/lib/env';

/** Split layout: brand panel from 1024 px, single centred column on tablet and phone. */
export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      <aside className="hidden flex-col overflow-hidden bg-[#073831] text-white lg:flex">
        <div className="flex items-center gap-3 px-12 pt-12 text-lg font-semibold"><BrandMark /> FMS</div>
        <div className="my-auto px-12 py-12">
          <p className="max-w-[12em] text-[clamp(38px,3.8vw,68px)] font-semibold leading-[1.12] tracking-[-0.045em]">
            From first enquiry <br />to <span className="text-[#a7decb]">final booking.</span>
          </p>
          <p className="mt-5 max-w-sm text-md leading-relaxed text-white/80">Manage leads, site visits and sales across all your properties in one workspace.</p>
        </div>
        <Architecture className="w-full" />
      </aside>
      <main id="main" className="flex flex-col px-5 py-8 sm:px-10">
        <div className="flex items-center justify-between lg:justify-end">
          <Link to="/login" className="flex items-center gap-2 lg:hidden"><span className="grid size-8 place-items-center rounded-md bg-accent text-sm font-semibold text-on-accent"><BrandMark /></span><span className="font-semibold">FMS</span></Link>
          {env.data !== 'api' && <SimulatedBadge label="Simulated sign-in" />}
        </div>
        <div className="mx-auto flex w-full max-w-[424px] flex-1 flex-col justify-center py-6">
          <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-fg-secondary">{subtitle}</p>}
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-6 text-sm text-fg-secondary">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
