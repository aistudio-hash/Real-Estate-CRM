import { useState } from 'react';
import { Navigate, useLocation, useNavigate } from '@/lib/router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import type { z } from 'zod';
import { Copy, Download } from 'lucide-react';
import { repositories, RepositoryError } from '@/data/repositories';
import { mfaSchema } from '@/data/schemas';
import type { Session } from '@/data/types';
import { homeFor, useSession } from '@/store/session';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/controls';
import { FormError, FormField } from '@/components/ui/form';
import { Skeleton, toast } from '@/components/ui/feedback';
import { AuthLayout } from './AuthLayout';

const copy = async (text: string, what: string) => {
  try { await navigator.clipboard.writeText(text); toast({ tone: 'success', title: `${what} copied` }); }
  catch { toast({ tone: 'error', title: 'Couldn’t copy', body: 'Select the text and copy it instead.' }); }
};

/**
 * Setting up two-step verification (real sign-in only): scan the QR code, confirm with the first code,
 * then save ten one-time recovery codes, shown only here.
 */
export function EnrollPage() {
  const { challenge, signIn } = useSession();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [done, setDone] = useState<{ session: Session; codes: string[] } | null>(null);
  const [saved, setSaved] = useState(false);
  const enrollment = useQuery({ queryKey: ['mfa-enrollment'], queryFn: repositories.auth.startEnrollment, enabled: !!challenge && !done, staleTime: Infinity, gcTime: 0, retry: false });
  const { register, handleSubmit, setError, formState: { errors } } = useForm<z.infer<typeof mfaSchema>>({ resolver: zodResolver(mfaSchema), defaultValues: { code: '' } });
  const confirm = useMutation({
    mutationFn: (code: string) => repositories.auth.confirmEnrollment(enrollment.data!.factorId, code),
    onSuccess: (r) => setDone({ session: r.session, codes: r.recoveryCodes }),
    onError: (e) => { if (e instanceof RepositoryError && e.field === 'code') setError('code', { message: e.message }); },
  });

  if (!challenge && !done) return <Navigate to="/login" replace />;

  if (done) {
    const text = done.codes.join('\n');
    const download = () => {
      const url = URL.createObjectURL(new Blob([`FMS recovery codes for ${done.session.email}\nEach code works once.\n\n${text}\n`], { type: 'text/plain' }));
      const a = Object.assign(document.createElement('a'), { href: url, download: 'fms-recovery-codes.txt' });
      a.click(); URL.revokeObjectURL(url);
    };
    return (
      <AuthLayout title="Save your recovery codes" subtitle="If you lose your phone, a recovery code lets you set up a new authenticator. Each code works once. We won’t show these again.">
        <div className="flex flex-col gap-4">
          <ol aria-label="Recovery codes" className="grid grid-cols-2 gap-2 rounded-lg border border-default bg-sunken p-4 font-mono text-sm max-[359px]:grid-cols-1">
            {done.codes.map((c) => <li key={c} className="text-fg">{c}</li>)}
          </ol>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" className="flex-1" onClick={() => copy(text, 'Recovery codes')}><Copy />Copy</Button>
            <Button type="button" variant="secondary" className="flex-1" onClick={download}><Download />Download</Button>
          </div>
          <label className="flex items-start gap-2 text-sm text-fg-secondary"><Checkbox checked={saved} onCheckedChange={(v) => setSaved(!!v)} className="mt-0.5" />I’ve saved these codes somewhere safe, away from my phone.</label>
          <Button type="button" size="lg" disabled={!saved} className="w-full"
            onClick={() => { signIn(done.session); navigate(from ?? homeFor(done.session.role, done.session.access), { replace: true }); }}>Continue</Button>
        </div>
      </AuthLayout>
    );
  }

  return (
    <AuthLayout title="Set up two-step verification" subtitle={<>Your role needs an authenticator app (such as Google Authenticator or Microsoft Authenticator) for <strong className="text-fg">{challenge?.maskedEmail}</strong>.</>}>
      <div className="flex flex-col gap-4">
        <FormError message={enrollment.error?.message} />
        <ol className="flex list-decimal flex-col gap-1 pl-5 text-sm text-fg-secondary">
          <li>Open your authenticator app and add an account.</li>
          <li>Scan this QR code, or type the key below.</li>
          <li>Enter the 6-digit code the app shows.</li>
        </ol>
        {enrollment.isPending ? <Skeleton className="mx-auto size-44" /> : enrollment.data && (
          <>
            <img src={enrollment.data.qr} alt="QR code to add FMS to your authenticator app" className="mx-auto size-44 rounded-md bg-white p-2" />
            <div className="flex items-center gap-2 rounded-md border border-default bg-sunken px-3 py-2">
              <code className="min-w-0 flex-1 break-all text-xs text-fg" aria-label="Setup key">{enrollment.data.secret}</code>
              <Button type="button" variant="ghost" size="sm" onClick={() => copy(enrollment.data!.secret, 'Key')}><Copy />Copy key</Button>
            </div>
          </>
        )}
        <form noValidate onSubmit={handleSubmit((v) => confirm.mutate(v.code))} className="flex flex-col gap-4">
          <FormError message={confirm.error && !(confirm.error instanceof RepositoryError && confirm.error.field) ? confirm.error.message : null} />
          <FormField label="Verification code" error={errors.code?.message}>
            {(p) => <Input inputMode="numeric" autoComplete="one-time-code" maxLength={6} placeholder="••••••" className="h-12 text-center text-lg font-semibold tracking-[0.5em]" {...p} {...register('code')} />}
          </FormField>
          <Button type="submit" size="lg" loading={confirm.isPending} disabled={!enrollment.data} className="w-full">Turn on two-step verification</Button>
        </form>
      </div>
    </AuthLayout>
  );
}
