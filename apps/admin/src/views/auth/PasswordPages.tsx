import { Link, useNavigate, useSearchParams } from '@/lib/router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import type { z } from 'zod';
import { Check, X } from 'lucide-react';
import { MailCheck } from '@/components/ui/icons';
import { useState } from 'react';
import { repositories, RepositoryError } from '@/data/repositories';
import { forgotSchema, passwordRules, resetSchema } from '@/data/schemas';
import { cn } from '@/lib/cn';
import { Button, buttonVariants } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FormError, FormField, PasswordInput } from '@/components/ui/form';
import { toast } from '@/components/ui/feedback';
import { env } from '@/lib/env';
import { AuthLayout } from './AuthLayout';

export function ForgotPasswordPage() {
  const { register, handleSubmit, getValues, formState: { errors } } = useForm<z.infer<typeof forgotSchema>>({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });
  const m = useMutation({ mutationFn: (email: string) => repositories.auth.requestPasswordReset(email) });

  if (m.isSuccess) return (
    <AuthLayout title="Check your email" subtitle={<>If an account exists for <strong className="text-fg">{getValues('email')}</strong>, we’ve sent a link to reset your password. It expires in 30 minutes.</>}
      footer={<Link to="/login" className="font-semibold text-accent-subtle-fg hover:underline">Back to sign in</Link>}>
      <div className="flex flex-col gap-3 rounded-lg border border-default bg-surface p-4">
        <MailCheck className="size-6 text-accent" aria-hidden />
        {env.data === 'api' ? <p className="text-sm text-fg-secondary">Open the link on this device and browser. Didn’t get it? Check spam, or ask your admin.</p> : <>
        <p className="text-sm text-fg-secondary">No email is actually sent in this prototype. Open the simulated link instead:</p>
        <Link to="/reset-password?token=demo-token" className={buttonVariants({ variant: 'secondary' })}>Open reset link (simulated)</Link></>}
      </div>
    </AuthLayout>
  );

  return (
    <AuthLayout title="Reset your password" subtitle="Enter your work email and we’ll send you a reset link."
      footer={<Link to="/login" className="font-semibold text-accent-subtle-fg hover:underline">Back to sign in</Link>}>
      <form noValidate onSubmit={handleSubmit((v) => m.mutate(v.email))} className="flex flex-col gap-4">
        <FormField label="Work email" error={errors.email?.message}>{(p) => <Input type="email" autoComplete="email" autoFocus {...p} {...register('email')} />}</FormField>
        <Button type="submit" size="lg" loading={m.isPending} className="w-full">Send reset link</Button>
      </form>
    </AuthLayout>
  );
}

export function ResetPasswordPage() {
  // Real-data mode: the reset link already signed this browser in for the reset (see app/auth/callback), so no token here.
  const linkToken = useSearchParams()[0].get('token') ?? '';
  const token = env.data === 'api' ? 'session' : linkToken;
  const navigate = useNavigate();
  const { register, handleSubmit, watch, formState: { errors, isSubmitted } } = useForm<z.infer<typeof resetSchema>>({ resolver: zodResolver(resetSchema), defaultValues: { password: '', confirm: '' } });
  const pw = watch('password');
  const [mfaCode, setMfaCode] = useState('');
  const m = useMutation({
    mutationFn: (password: string) => repositories.auth.resetPassword(token, password, mfaCode || undefined),
    onSuccess: () => {
      if (env.data === 'api') { navigate('/login?reset=1', { replace: true }); return; }
      toast({ tone: 'success', title: 'Password updated', body: 'Sign in with your new password (demo password still works).' }); navigate('/login', { replace: true });
    },
  });

  return (
    <AuthLayout title="Choose a new password" subtitle="Use something you don’t use anywhere else."
      footer={<Link to="/login" className="font-semibold text-accent-subtle-fg hover:underline">Back to sign in</Link>}>
      <form noValidate onSubmit={handleSubmit((v) => m.mutate(v.password))} className="flex flex-col gap-4">
        {/* People with an authenticator confirm the reset with it (real-data mode); the server asks for it. */}
        {(() => { const needsCode = m.error instanceof RepositoryError && m.error.field === 'mfaCode'; return <>
        <FormError message={!token ? 'This reset link is invalid or has expired. Request a new one.' : needsCode ? null : m.error?.message} />
        {(needsCode || mfaCode) && <FormField label="Authenticator code" error={needsCode ? m.error?.message : undefined}>
          {(p) => <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={(e) => setMfaCode(e.target.value)} {...p} />}
        </FormField>}</>; })()}
        <FormField label="New password" error={errors.password?.message}>{(p) => <PasswordInput autoComplete="new-password" {...p} {...register('password')} />}</FormField>
        <ul className="flex flex-col gap-1.5 text-sm" aria-label="Password rules">
          {passwordRules.map((r) => {
            const ok = r.test(pw ?? '');
            return (
              <li key={r.id} className={cn('flex items-center gap-2', ok ? 'text-success' : isSubmitted ? 'text-error' : 'text-fg-secondary')}>
                {ok ? <Check className="size-4" aria-hidden /> : <X className="size-4" aria-hidden />}{r.label}<span className="sr-only">{ok ? ' — met' : ' — not met'}</span>
              </li>
            );
          })}
        </ul>
        <FormField label="Confirm new password" error={errors.confirm?.message}>{(p) => <PasswordInput autoComplete="new-password" {...p} {...register('confirm')} />}</FormField>
        <Button type="submit" size="lg" loading={m.isPending} disabled={!token} className="w-full">Update password</Button>
      </form>
    </AuthLayout>
  );
}
