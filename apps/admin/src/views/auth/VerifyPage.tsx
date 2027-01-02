import { useEffect, useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from '@/lib/router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import type { z } from 'zod';
import { repositories, RepositoryError } from '@/data/repositories';
import { mfaSchema, realRecoverySchema, recoverySchema } from '@/data/schemas';
import { homeFor, useSession } from '@/store/session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormError, FormField } from '@/components/ui/form';
import { toast } from '@/components/ui/feedback';
import { env } from '@/lib/env';
import type { Session, SignInResult } from '@/data/types';
import { AuthLayout } from './AuthLayout';

/** Step 2 of sign-in: authenticator code, or a one-time recovery code (mode="recovery"). */
export function VerifyPage({ mode = 'code' }: { mode?: 'code' | 'recovery' }) {
  const { challenge, session, signIn } = useSession();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [cooldown, setCooldown] = useState(30);
  useEffect(() => { if (cooldown <= 0) return; const t = setTimeout(() => setCooldown((c) => c - 1), 1000); return () => clearTimeout(t); }, [cooldown]);
  const schema = mode === 'code' ? mfaSchema : env.data === 'api' ? realRecoverySchema : recoverySchema;
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.infer<typeof mfaSchema>>({ resolver: zodResolver(schema), defaultValues: { code: '' } });
  const m = useMutation({
    mutationFn: async (code: string): Promise<SignInResult> => (mode === 'code'
      ? { kind: 'signed_in', session: await repositories.auth.verifyMfa(challenge!.id, code) }
      : repositories.auth.useRecoveryCode(challenge!.id, code)),
    onSuccess: (r) => {
      // A real recovery code only removes the lost authenticator: set up a new one before going on.
      if (r.kind === 'enroll_mfa') { navigate('/login/enroll', { replace: true, state: { from } }); return; }
      if (r.kind === 'signed_in') { const session: Session = r.session; signIn(session); navigate(from ?? homeFor(session.role, session.access), { replace: true }); }
    },
    onError: (e) => { if (e instanceof RepositoryError && e.field === 'code') setError('code', { message: e.message }); },
  });
  // Once signed in, the success handler is already taking the person on; don't race it back to /login.
  if (!challenge) return session ? null : <Navigate to="/login" replace />;
  const fieldError = errors.code?.message;
  const bannerError = m.error && !(m.error instanceof RepositoryError && m.error.field) ? m.error.message : null;

  return mode === 'code' ? (
    <AuthLayout title="Two-step verification" subtitle={<>Enter the 6-digit code from your authenticator app for <strong className="text-fg">{challenge.maskedEmail}</strong>.</>}
      footer={<div className="flex flex-col gap-2"><Link to="/login/recovery" state={{ from }} className="font-semibold text-accent-subtle-fg hover:underline">Use a recovery code instead</Link><Link to="/login" className="hover:underline">Back to sign in</Link></div>}>
      <form noValidate onSubmit={handleSubmit((v) => m.mutate(v.code))} className="flex flex-col gap-4">
        <FormError message={bannerError} />
        <FormField label="Verification code" error={fieldError} hint={env.data === 'api' ? 'Open your authenticator app and type the code shown for FMS.' : 'Demo code: 246810'}>
          {(p) => <Input autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" className="h-12 text-center text-lg font-semibold tracking-[0.5em]" {...p} {...register('code')} />}
        </FormField>
        <Button type="submit" size="lg" loading={m.isPending} className="w-full">Verify</Button>
        {env.data !== 'api' && <Button type="button" variant="ghost" disabled={cooldown > 0} onClick={() => { setCooldown(30); toast({ tone: 'info', title: 'Code re-sent (simulated)', body: 'No SMS or email was sent.' }); }}>
          {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
        </Button>}
      </form>
    </AuthLayout>
  ) : (
    <AuthLayout title="Use a recovery code" subtitle={env.data === 'api'
      ? 'Each recovery code works once. It removes your lost authenticator; you then set up a new one before you continue.'
      : 'Each recovery code works once. You saved them when you turned on two-step verification.'}
      footer={<Link to="/login/verify" state={{ from }} className="font-semibold text-accent-subtle-fg hover:underline">Use your authenticator app</Link>}>
      <form noValidate onSubmit={handleSubmit((v) => m.mutate(v.code))} className="flex flex-col gap-4">
        <FormError message={bannerError} />
        <FormField label="Recovery code" error={fieldError} hint={env.data === 'api' ? 'Like 3f9a2-07c1d-b5e48-9a0f3, from the codes you saved.' : 'Demo code: FMS-7Q2K-91XD'}>
          {(p) => <Input autoFocus autoCapitalize={env.data === 'api' ? 'none' : 'characters'} placeholder={env.data === 'api' ? 'xxxxx-xxxxx-xxxxx-xxxxx' : 'FMS-XXXX-XXXX'} className={env.data === 'api' ? 'tracking-wider' : 'uppercase tracking-wider'} {...p} {...register('code')} />}
        </FormField>
        <Button type="submit" size="lg" loading={m.isPending} className="w-full">{env.data === 'api' ? 'Use code' : 'Sign in'}</Button>
      </form>
    </AuthLayout>
  );
}
