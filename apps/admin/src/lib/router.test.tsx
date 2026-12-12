import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NavLink, isActivePath, useLocation, useNavigate, useSearchParams } from './router';
import { memoryRouter } from '@/test/router';

describe('router helpers on Next.js navigation', () => {
  it('marks the current nav link as the page, exactly when end is set', () => {
    memoryRouter.reset('/leads/L1');
    render(<><NavLink to="/leads">Leads</NavLink><NavLink to="/" end>Home</NavLink></>);
    expect(screen.getByText('Leads')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByText('Home')).not.toHaveAttribute('aria-current');
    expect(isActivePath('/leadsources', '/leads')).toBe(false);
  });

  it('carries "where I was going" as ?next= and reads it back as state.from', () => {
    memoryRouter.reset('/login');
    let nav: ReturnType<typeof useNavigate> = () => {};
    const Probe = () => { nav = useNavigate(); const l = useLocation(); return <p>{l.state?.from ?? 'none'}</p>; };
    render(<Probe />);
    act(() => nav('/login/verify', { state: { from: '/leads' } }));
    expect(memoryRouter.path).toBe('/login/verify');
    expect(screen.getByText('/leads')).toBeInTheDocument();
  });

  it('ignores a ?next= that points to another site', () => {
    memoryRouter.reset('/login?next=//evil.example');
    const Probe = () => <p>{useLocation().state?.from ?? 'none'}</p>;
    render(<Probe />);
    expect(screen.getByText('none')).toBeInTheDocument();
  });

  it('sets search parameters on the current path', async () => {
    memoryRouter.reset('/leads');
    const Probe = () => { const [p, set] = useSearchParams(); return <button onClick={() => set({ lead: 'L2' })}>{p.get('lead') ?? 'none'}</button>; };
    render(<Probe />);
    await userEvent.click(screen.getByRole('button'));
    expect(screen.getByRole('button')).toHaveTextContent('L2');
  });
});
