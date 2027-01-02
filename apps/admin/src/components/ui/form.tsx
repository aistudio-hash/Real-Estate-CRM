/**
 * react-hook-form bindings for the design-system controls.
 * Every field gets a label, an id, aria-invalid and aria-describedby wired to its hint/error.
 */
import { forwardRef, useId, useState, type InputHTMLAttributes, type ReactNode } from 'react';
import { CircleAlert, Eye, EyeOff } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Input } from './input';
import { Switch } from './controls';

export function FormField({ label, hint, error, children, optional, className }: {
  label: string; hint?: ReactNode; error?: string; optional?: boolean; className?: string;
  children: (p: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode;
}) {
  const id = useId();
  const descId = error || hint ? id + '-d' : undefined;
  return (
    // The scroll margin keeps the error under a field on screen when a refused form jumps to that field.
    <div className={cn('flex flex-col gap-1.5 [&_:is(input,select,textarea)]:scroll-mb-14', className)}>
      <label htmlFor={id} className="text-sm font-semibold text-fg">{label}{optional && <span className="ml-1 font-normal text-fg-muted">(optional)</span>}</label>
      {children({ id, 'aria-describedby': descId, 'aria-invalid': error ? true : undefined })}
      {error ? (
        <p id={descId} className="flex items-center gap-1 text-xs font-medium text-error motion-safe:animate-[fms-pop_var(--fms-duration-state)_var(--fms-ease-out)]"><CircleAlert className="size-3.5 shrink-0" aria-hidden />{error}</p>
      ) : hint ? <p id={descId} className="text-xs text-fg-muted">{hint}</p> : null}
    </div>
  );
}

export const PasswordInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>((props, ref) => {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Input ref={ref} type={show ? 'text' : 'password'} className="pr-11" {...props} />
      <button type="button" onClick={() => setShow((s) => !s)} aria-label={show ? 'Hide password' : 'Show password'} aria-pressed={show}
        className="absolute right-1 top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-sm text-fg-muted hover:bg-hover hover:text-fg">
        {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
      </button>
    </div>
  );
});
PasswordInput.displayName = 'PasswordInput';

/** Form-level error banner (server / repository errors), announced to screen readers. */
export const FormError = ({ message }: { message?: string | null }) =>
  message ? (
    <div role="alert" className="flex items-start gap-2 rounded-md border border-error/30 bg-error-subtle px-3 py-2.5 text-sm text-error">
      <CircleAlert className="mt-0.5 size-4 shrink-0" aria-hidden /><span>{message}</span>
    </div>
  ) : null;

/** Label + hint + switch on one row; the hint is the switch's description. */
export function ToggleRow({ label, hint, checked, onChange, id }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void; id: string }) {
  return (
    <div className="flex items-start justify-between gap-4 py-3">
      <div><label htmlFor={id} className="text-sm font-semibold text-fg">{label}</label><p id={id + '-h'} className="text-xs text-fg-muted">{hint}</p></div>
      <Switch id={id} aria-describedby={id + '-h'} checked={checked} onCheckedChange={onChange} />
    </div>
  );
}
