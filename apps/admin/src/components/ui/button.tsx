import { forwardRef, type ButtonHTMLAttributes } from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { LoaderCircle } from 'lucide-react';
import { cn } from '@/lib/cn';

export const buttonVariants = cva(
  'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-md font-semibold motion-safe:active:scale-[.97] motion-safe:hover:-translate-y-px transition-[color,background-color,border-color,box-shadow,scale,translate] transition-fms select-none ' +
    'disabled:pointer-events-none disabled:bg-disabled disabled:text-fg-disabled disabled:border-transparent [&_svg]:size-4 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-button text-on-button shadow-[inset_0_1px_0_rgb(255_255_255/.3),0_1px_2px_rgb(0_21_14/.16)] hover:bg-button-hover hover:shadow-[inset_0_1px_0_rgb(255_255_255/.35),0_8px_20px_-8px_var(--fms-highlight)]',
        secondary: 'border border-button-2/45 bg-surface text-button-2-fg hover:border-button-2 hover:bg-accent-subtle',
        ghost: 'hover:!translate-y-0 text-fg-secondary hover:bg-hover hover:text-fg disabled:bg-transparent',
        ai: 'border border-ai-border bg-ai-subtle text-ai hover:border-ai/40',
        destructive: 'bg-error text-surface hover:opacity-90',
        link: 'hover:!translate-y-0 h-auto px-0 text-accent-subtle-fg underline-offset-4 hover:underline',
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
