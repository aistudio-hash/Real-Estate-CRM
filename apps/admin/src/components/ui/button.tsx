import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/cn';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md font-semibold motion-safe:active:scale-[.97] transition-[color,background-color,border-color,box-shadow,scale] transition-fms select-none ' +
    'disabled:pointer-events-none disabled:bg-disabled disabled:text-fg-disabled disabled:border-transparent [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-accent text-on-accent shadow-[0_1px_2px_rgb(15_27_45/.12)] hover:bg-accent-hover hover:shadow-[0_6px_16px_-6px_var(--fms-accent)]',
        secondary: 'border border-default bg-surface text-fg hover:border-strong hover:bg-hover',
        ghost: 'text-fg-secondary hover:bg-hover hover:text-fg disabled:bg-transparent',
        ai: 'border border-ai-border bg-ai-subtle text-ai hover:border-ai/40',
        destructive: 'bg-error text-surface hover:opacity-90',
        link: 'h-auto px-0 text-accent-subtle-fg underline-offset-4 hover:underline',
      },
      size: {
        sm: 'h-8 px-3 text-sm',
        md: 'h-10 px-4 text-sm',
        lg: 'h-11 px-5 text-base',
        icon: 'size-10',
        'icon-sm': 'size-8',
      },
    },
    defaultVariants: { variant: 'primary', size: 'md' },
  },
);

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, loading, disabled, children, type = 'button', ...props }, ref) => (
    <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)}
      disabled={disabled || loading} aria-busy={loading || undefined} {...props}>
      {loading && <LoaderCircle className="animate-spin" aria-hidden />}
      {children}
    </button>
  ),
);
Button.displayName = 'Button';
