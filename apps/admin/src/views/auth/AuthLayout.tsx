import { useEffect, type ReactNode } from 'react';
import { Link, useSearchParams } from '@/lib/router';
import { useBrandByLink } from '@/data/queries';
import { ClientMark, useTabTitle } from '@/components/shell/ClientMark';
import { Architecture, BrandMark } from '@/components/ui/Architecture';
import { SimulatedBadge } from '@/components/domain/StatusPill';
import { env } from '@/lib/env';

const KEPT = 'fms.client';
/** `/login?client=<name>` shows that client's name. Kept for this tab, so the code and password pages show it too. */
function useClientBrand() {
  const asked = useSearchParams()[0].get('client');
  const link = asked ?? sessionStorage.getItem(KEPT);
  useEffect(() => { if (asked !== null) sessionStorage.setItem(KEPT, asked); }, [asked]);
  const q = useBrandByLink(link);
  useTabTitle(q.data?.name);
  return { brand: q.data, waiting: q.isLoading };
}

/** Split layout: brand panel from 1024 px, single centred column on tablet and phone. */
export function AuthLayout({ title, subtitle, children, footer }: { title: string; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode }) {
  const { brand, waiting } = useClientBrand();
  const name = waiting ? '' : brand?.name ?? 'FMS';
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* Let the form set the row height. Only the decorative artwork crops on short screens. */}
      <aside className="hidden flex-col [contain:size] bg-[var(--fms-navy)] text-white lg:flex">
        <div className="flex items-center gap-3 px-12 pt-[clamp(20px,5dvh,48px)] text-lg font-semibold">{brand ? <ClientMark brand={brand} /> : !waiting && <BrandMark />} {name}</div>
        <div className="my-auto px-12 py-[clamp(20px,5dvh,48px)]">
          <p className="max-w-[12em] text-[clamp(38px,3.8vw,68px)] font-semibold leading-[1.12] tracking-[-0.045em]">
            From first enquiry <br />to <span className="text-[#5fe0d3]">final booking.</span>
          </p>
          <p className="mt-5 max-w-sm text-md leading-relaxed text-white/80">Manage leads, site visits and sales across all your properties in one workspace.</p>
        </div>
        <div className="min-h-0 overflow-hidden">
          <Architecture className="w-full" />
        </div>
      </aside>
      <main id="main" className="flex flex-col px-5 py-4 sm:px-10">
        <div className="flex items-center justify-between lg:justify-end">
          <Link to="/login" className="flex items-center gap-2 lg:hidden">{brand ? <ClientMark brand={brand} /> : !waiting && <span className="grid size-8 place-items-center rounded-md bg-accent text-sm font-semibold text-on-accent"><BrandMark /></span>}<span className="font-semibold">{name}</span></Link>
          {env.data !== 'api' && <SimulatedBadge label="Simulated sign-in" />}
        </div>
        <div className="mx-auto flex w-full max-w-[424px] flex-1 flex-col justify-center py-3">
          <h1 className="text-2xl font-semibold tracking-tight text-fg">{title}</h1>
          {subtitle && <p className="mt-1.5 text-sm text-fg-secondary">{subtitle}</p>}
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-6 text-sm text-fg-secondary">{footer}</div>}
        </div>
      </main>
    </div>
  );
}
