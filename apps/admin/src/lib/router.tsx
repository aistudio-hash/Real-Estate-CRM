'use client';
/**
 * The few routing helpers the screens use, on top of Next.js navigation (replaces react-router-dom).
 * "Where was I going?" travels as ?next=… instead of history state, so it survives a full page load.
 */
import NextLink from 'next/link';
import { safeNext } from './safeNext';
import { useParams as useNextParams, usePathname, useRouter, useSearchParams as useNextSearchParams } from 'next/navigation';
import { forwardRef, useEffect, type AnchorHTMLAttributes, type ReactNode } from 'react';

type State = { from?: string | null } | undefined;

/** Adds ?next=<from> when navigation carries a "from" state. */
const withNext = (to: string, state?: State) => {
  if (!state?.from) return to;
  return `${to}${to.includes('?') ? '&' : '?'}next=${encodeURIComponent(state.from)}`;
};

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & { to: string; replace?: boolean; state?: State; children?: ReactNode };

export const Link = forwardRef<HTMLAnchorElement, LinkProps>(function Link({ to, replace, state, ...rest }, ref) {
  return <NextLink ref={ref} href={withNext(to, state)} replace={replace} {...rest} />;
});

type NavLinkProps = Omit<LinkProps, 'className'> & { end?: boolean; className?: string | ((s: { isActive: boolean }) => string) };

export const isActivePath = (pathname: string, to: string, end?: boolean) =>
  end || to === '/' ? pathname === to : pathname === to || pathname.startsWith(`${to.replace(/\/$/, '')}/`);

export const NavLink = forwardRef<HTMLAnchorElement, NavLinkProps>(function NavLink({ to, end, className, ...rest }, ref) {
  const isActive = isActivePath(usePathname() ?? '/', to, end);
  const cls = typeof className === 'function' ? className({ isActive }) : [className, isActive ? 'active' : ''].filter(Boolean).join(' ');
  return <Link ref={ref} to={to} className={cls} aria-current={isActive ? 'page' : undefined} {...rest} />;
});

export function useNavigate() {
  const router = useRouter();
  return (to: string | number, opts: { replace?: boolean; state?: State } = {}) => {
    if (typeof to === 'number') return router.back();
    const href = withNext(to, opts.state);
    if (opts.replace) router.replace(href); else router.push(href);
  };
}

export function Navigate({ to, replace, state }: { to: string; replace?: boolean; state?: State }) {
  const navigate = useNavigate();
  useEffect(() => { navigate(to, { replace, state }); }, [to]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

export function useParams<T extends Record<string, string | undefined> = Record<string, string | undefined>>(): T {
  return (useNextParams() ?? {}) as T;
}

/** `state.from` is the ?next= parameter, so screens that read it keep working. */
export function useLocation() {
  const pathname = usePathname() ?? '/';
  const params = useNextSearchParams();
  const search = params?.toString() ? `?${params.toString()}` : '';
  const next = params?.get('next');
  // Only same-site paths: never send someone to another site after sign-in.
  const from = safeNext(next);
  return { pathname, search, state: from ? { from } : null };
}

export function useSearchParams(): [URLSearchParams, (next: URLSearchParams | Record<string, string>, opts?: { replace?: boolean }) => void] {
  const params = new URLSearchParams(useNextSearchParams()?.toString() ?? '');
  const set = (next: URLSearchParams | Record<string, string>, opts: { replace?: boolean } = {}) => {
    const q = new URLSearchParams(next as Record<string, string>).toString();
    // Only the address changes, so the browser does it (Next.js follows it). Through the router a page like /admin/businesses/[id]
    // was fetched again and then loaded in full: slow, and the demo forgot everything.
    window.history[opts.replace === false ? 'pushState' : 'replaceState'](null, '', q ? `?${q}` : window.location.pathname);
  };
  return [params, set];
}
