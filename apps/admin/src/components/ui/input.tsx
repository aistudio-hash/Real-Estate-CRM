import { forwardRef, useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { ChevronDown, Search } from 'lucide-react';
import { cn } from '@/lib/cn';

const field =
  'h-10 w-full rounded-md border border-default bg-surface px-3 text-sm text-fg placeholder:text-fg-muted transition-colors transition-fms ' +
  'hover:border-strong focus-visible:outline-2 focus-visible:outline-focus focus-visible:outline-offset-0 focus-visible:border-transparent ' +
  'disabled:bg-disabled disabled:text-fg-disabled aria-[invalid=true]:border-error';

export const Input = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(({ className, ...p }, ref) => (
  <input ref={ref} className={cn(field, className)} {...p} />
));
Input.displayName = 'Input';

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaHTMLAttributes<HTMLTextAreaElement>>(({ className, rows = 3, ...p }, ref) => (
  <textarea ref={ref} rows={rows} className={cn(field, 'h-auto min-h-20 resize-y py-2 leading-relaxed', className)} {...p} />
));
Textarea.displayName = 'Textarea';

export const SearchField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement> & { shortcut?: string }>(
  ({ className, shortcut, ...p }, ref) => (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
      <input ref={ref} type="search" className={cn(field, 'pl-9', shortcut && 'pr-12')} {...p} />
      {shortcut && (
        <kbd className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 rounded-sm border border-default border-b-2 bg-surface px-1.5 font-mono text-[11px] text-fg-muted">
          {shortcut}
        </kbd>
      )}
    </div>
  ),
);
SearchField.displayName = 'SearchField';

export const Select = forwardRef<HTMLSelectElement, SelectHTMLAttributes<HTMLSelectElement>>(({ className, children, ...p }, ref) => (
  <div className={cn('relative', className)}>
    <select ref={ref} className={cn(field, 'appearance-none pr-9')} {...p}>{children}</select>
    <ChevronDown className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
  </div>
));
Select.displayName = 'Select';

/** Label + control + hint/error, wired with ids for screen readers. */
export function Field({ label, hint, error, children }: {
  label: string; hint?: string; error?: string; children: (props: { id: string; 'aria-describedby'?: string; 'aria-invalid'?: boolean }) => ReactNode;
}) {
  const id = useId();
  const descId = hint || error ? id + '-desc' : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-sm font-semibold text-fg">{label}</label>
      {children({ id, 'aria-describedby': descId, 'aria-invalid': error ? true : undefined })}
      {(error || hint) && (
        <p id={descId} className={cn('text-xs', error ? 'text-error' : 'text-fg-muted')}>{error ?? hint}</p>
      )}
    </div>
  );
}
