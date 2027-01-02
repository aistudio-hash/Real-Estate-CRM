/** A client's own look in the shell and at sign-in: the picture or first letter, and the name on the browser tab. */
import { useEffect } from 'react';
import { textOn, type Brand } from '@fms/shared/control';
import { cn } from '@/lib/cn';
import { BrandMark } from '@/components/ui/Architecture';

const DEFAULT_TITLE = 'Real Estate Funnel Management System';

export function ClientMark({ brand, className }: { brand?: Pick<Brand, 'name' | 'colour' | 'logo'> | null; className?: string }) {
  const own = brand?.colour || brand?.logo ? brand : null;
  return (
    <span className={cn('grid size-8 shrink-0 place-items-center overflow-hidden rounded-md text-sm font-semibold', !own && 'bg-gradient-to-br from-[#21bfaf] to-[#03738c] text-[#001d55] shadow-[0_6px_16px_-6px_var(--fms-accent)]', className)} aria-hidden
      style={own ? { background: own.colour ?? '#ffffff', color: textOn(own.colour ?? '#ffffff') } : undefined}>
      {!own ? <BrandMark /> : own.logo ? <img src={own.logo} alt="" className="size-full object-contain p-1" /> : own.name.charAt(0).toUpperCase()}
    </span>
  );
}

/** Empty name: our own title. */
export function useTabTitle(name?: string, page?: string) {
  useEffect(() => {
    const title = name ? [page, name].filter(Boolean).join(' · ') : DEFAULT_TITLE;
    const set = () => { if (document.title !== title) document.title = title; };
    set();
    // Next puts the app's own title back when a page arrives later than its address, as from the bell.
    const later = new MutationObserver(set);
    later.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => later.disconnect();
  }, [name, page]);
}
