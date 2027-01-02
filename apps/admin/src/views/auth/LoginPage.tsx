import { LOCKED_TEXT } from '@/data/locked';
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from '@/lib/router';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { ArrowRight, Check } from 'lucide-react';
import { KeyRound, ShieldCheck, UserRound, Building2 } from '@/components/ui/icons';
import { repositories } from '@/data/repositories';
import { signInSchema, type SignInInput } from '@/data/schemas';
import { DEMO_PASSWORD } from '@/data/mock/platform';
import { homeFor, useSession } from '@/store/session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/controls';
import { FormError, FormField, PasswordInput } from '@/components/ui/form';
import { env } from '@/lib/env';
import { AuthLayout } from './AuthLayout';

const DEMO_ACCOUNTS = [
  { email: 'owner@fms.demo', icon: ShieldCheck, label: 'Amuwa: full access', note: 'Every client · MFA' },
  { email: 'leena@fms.demo', icon: ShieldCheck, label: 'Amuwa: billing', note: 'Bills and payments only · MFA' },
  { email: 'isha@fms.demo', icon: ShieldCheck, label: 'Amuwa: projects', note: 'Two clients only · MFA' },
  { email: 'kavya@sahyadri.demo', icon: Building2, label: 'Client: admin', note: 'Sahyadri Developers · MFA' },
  { email: 'siddharth@sahyadri.demo', icon: UserRound, label: 'Client: salesperson', note: 'No MFA' },
];

/** Why the person is back at sign-in, from the address (?expired=1 …), in plain words. */
const NOTICES: Record<string, { tone: 'info' | 'error'; text: string }> = {
  expired: { tone: 'info', text: 'Your session ended. Please sign in again.' },
  suspended: { tone: 'error', text: 'This account is suspended. Ask your admin.' },
  business_suspended: { tone: 'error', text: LOCKED_TEXT },
  confirmed: { tone: 'info', text: 'Email confirmed. Please sign in.' },
  reset: { tone: 'info', text: 'Password updated. Sign in with your new password.' },
  link_invalid: { tone: 'error', text: 'That link is invalid or has expired. Request a new one.' },
};

export function LoginPage() {
  const { session, signIn, setChallenge } = useSession();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [params] = useSearchParams();
  const notice = NOTICES[Object.keys(NOTICES).find((k) => params.has(k)) ?? ''];
  const [remember, setRemember] = useState(true);
  const { control, register, handleSubmit, setValue, formState: { errors } } = useForm<SignInInput>({ resolver: zodResolver(signInSchema), defaultValues: { email: '', password: '' } });
  const email = useWatch({ control, name: 'email' });
  const m = useMutation({
    mutationFn: repositories.auth.signIn,
    onSuccess: (r) => {
      if (r.kind === 'mfa_required') { setChallenge({ id: r.challengeId, maskedEmail: r.maskedEmail }); navigate('/login/verify', { state: { from } }); }
      else if (r.kind === 'enroll_mfa') { setChallenge({ id: 'enroll', maskedEmail: r.maskedEmail }); navigate('/login/enroll', { state: { from } }); }
      else { signIn(r.session); navigate(from ?? homeFor(r.session.role, r.session.access), { replace: true }); }
    },
  });
  if (session) return <Navigate to={from ?? homeFor(session.role, session.access)} replace />;

  return (
    <AuthLayout title="Sign in" subtitle="Welcome back to your workspace.">
      <form noValidate onSubmit={handleSubmit((v) => m.mutate({ ...v, remember }))} className="flex flex-col gap-4 [@media(max-height:580px)]:gap-2">
        {notice && !m.error && (notice.tone === 'error' ? <FormError message={notice.text} /> : <p role="status" className="rounded-md border border-default bg-sunken px-3 py-2 text-sm text-fg-secondary">{notice.text}</p>)}
        <FormError message={m.error?.message} />
        <FormField label="Work email" error={errors.email?.message}>{(p) => <Input type="email" autoComplete="username" placeholder="name@company.com" {...p} {...register('email')} />}</FormField>
        <FormField label="Password" error={errors.password?.message}>{(p) => <PasswordInput autoComplete="current-password" {...p} {...register('password')} />}</FormField>
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-sm text-fg-secondary"><Checkbox checked={remember} onCheckedChange={(v) => setRemember(!!v)} />Keep me signed in</label>
          <Link to="/forgot-password" className="text-sm font-semibold text-accent-subtle-fg hover:underline">Forgot password?</Link>
        </div>
        <Button type="submit" size="lg" loading={m.isPending} className="mt-1 w-full lg:h-10">{m.isPending ? 'Signing in…' : 'Sign in'}{!m.isPending && <ArrowRight aria-hidden />}</Button>
      </form>

      {env.data !== 'api' && <section aria-labelledby="demo-h" className="mt-4 border-t border-default pt-3 [@media(max-height:580px)]:mt-2 [@media(max-height:580px)]:pt-1">
        <h2 id="demo-h" className="flex items-center gap-2 text-sm font-semibold text-fg"><KeyRound className="size-4 text-accent" aria-hidden />Demo accounts</h2>
        <p className="mt-1 text-xs text-fg-secondary">Select a role to fill in the form. Password <code className="font-semibold">{DEMO_PASSWORD}</code> · MFA code <code className="font-semibold">246810</code></p>
        <ul className="mt-2 grid grid-cols-3 gap-1.5">
          {DEMO_ACCOUNTS.map((a) => (
            <li key={a.email}>
              <button type="button" onClick={() => { setValue('email', a.email, { shouldValidate: true }); setValue('password', DEMO_PASSWORD, { shouldValidate: true }); }}
                title={a.email} className="relative flex h-full w-full flex-col items-center justify-center gap-1 rounded-md border border-default bg-surface px-1 py-2 text-center text-xs transition-colors hover:bg-hover aria-pressed:border-accent aria-pressed:bg-selected"
                aria-pressed={email === a.email}>
                <a.icon className="size-4 shrink-0 text-accent" aria-hidden />
                <span className="min-w-0 flex-1"><span className="block font-semibold text-fg">{a.label}</span><span className="sr-only">{a.email}</span></span>
                <span className="text-xs text-fg-secondary"><span className="sr-only">{a.note}</span><span aria-hidden>{a.note.endsWith("· MFA") ? "MFA" : "No MFA"}</span></span>
                {email === a.email && <Check className="absolute right-1 top-1 size-4 text-accent" aria-hidden />}
              </button>
            </li>
          ))}
        </ul>
      </section>}
    </AuthLayout>
  );
}
