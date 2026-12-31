/** Dialog, Sheet (side drawer) and DropdownMenu, all on Radix for focus trapping and Escape handling. */
import type { ComponentProps, ReactNode } from 'react';
import * as D from '@radix-ui/react-dialog';
import * as M from '@radix-ui/react-dropdown-menu';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

export const Dialog = D.Root;
export const DialogTrigger = D.Trigger;
export const DialogClose = D.Close;

const Backdrop = () => <D.Overlay className="fixed inset-0 z-40 bg-overlay backdrop-blur-[2px] data-[state=open]:animate-[fms-fade_var(--fms-duration-modal)_var(--fms-ease-out)] data-[state=closed]:animate-[fms-fade-out_var(--fms-duration-state)_var(--fms-ease-in-out)]" />;

export function DialogContent({ title, description, children, footer, size = 'md', className, onCloseAutoFocus }: {
  title: string; description?: string; children?: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg'; className?: string;
  /** Where the focus goes afterwards, for a dialog that a menu item opened (the item is gone by then). */
  onCloseAutoFocus?: () => void;
}) {
  const w = { sm: 'var(--fms-modal-sm)', md: 'var(--fms-modal-md)', lg: 'var(--fms-modal-lg)' }[size];
  return (
    <D.Portal>
      <Backdrop />
      <D.Content style={{ maxWidth: w }} onCloseAutoFocus={onCloseAutoFocus}
        className={cn('fixed left-1/2 top-1/2 z-50 flex max-h-[calc(100dvh-32px)] w-[calc(100vw-32px)] -translate-x-1/2 -translate-y-1/2 flex-col rounded-xl border border-default bg-raised shadow-lg data-[state=open]:animate-[fms-pop_var(--fms-duration-modal)_var(--fms-ease-spring)] data-[state=closed]:animate-[fms-pop-out_var(--fms-duration-state)_var(--fms-ease-in-out)]', className)}>
        <div className="flex items-start justify-between gap-4 border-b border-subtle p-5">
          <div>
            <D.Title className="text-lg font-semibold text-fg">{title}</D.Title>
            {description ? <D.Description className="mt-1 text-sm text-fg-muted">{description}</D.Description> : <D.Description className="sr-only">{title}</D.Description>}
          </div>
          <D.Close className="-m-1 grid size-9 place-items-center rounded-md text-fg-muted hover:bg-hover hover:text-fg" aria-label="Close">
            <X className="size-5" />
          </D.Close>
        </div>
        <div className="overflow-y-auto p-5 empty:hidden">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-subtle p-4">{footer}</div>}
      </D.Content>
    </D.Portal>
  );
}

/** Side sheet: right for record drawers, left for the mobile navigation drawer. */
export function SheetContent({ side = 'right', title, hideTitle, children, className, width = 'var(--fms-drawer-width)' }: {
  side?: 'left' | 'right'; title: string; hideTitle?: boolean; children: ReactNode; className?: string; width?: string;
}) {
  return (
    <D.Portal>
      <Backdrop />
      <D.Content style={{ width: `min(${width}, calc(100vw - 48px))` }}
        className={cn('fixed inset-y-0 z-50 flex flex-col bg-raised shadow-lg focus:outline-none',
          side === 'left' ? 'left-0 border-r border-default data-[state=open]:animate-[fms-in-left_var(--fms-duration-panel)_var(--fms-ease-out)] data-[state=closed]:animate-[fms-out-left_var(--fms-duration-state)_var(--fms-ease-in-out)]'
            : 'right-0 border-l border-default data-[state=open]:animate-[fms-in-right_var(--fms-duration-panel)_var(--fms-ease-out)] data-[state=closed]:animate-[fms-out-right_var(--fms-duration-state)_var(--fms-ease-in-out)]', className)}>
        <D.Title className={hideTitle ? 'sr-only' : 'border-b border-subtle p-5 text-lg font-semibold'}>{title}</D.Title>
        <D.Description className="sr-only">{title}</D.Description>
        {children}
      </D.Content>
    </D.Portal>
  );
}

export const DropdownMenu = M.Root;
export const DropdownMenuTrigger = M.Trigger;
export const DropdownMenuContent = ({ className, align = 'end', ...p }: ComponentProps<typeof M.Content>) => (
  <M.Portal>
    <M.Content align={align} sideOffset={6}
      className={cn('z-50 min-w-48 origin-[var(--radix-dropdown-menu-content-transform-origin)] rounded-lg border border-default bg-raised/90 p-1 shadow-lg backdrop-blur-md data-[state=open]:animate-[fms-menu-in_var(--fms-duration-panel)_var(--fms-ease-out)] data-[state=closed]:animate-[fms-fade-out_var(--fms-duration-hover)_var(--fms-ease-in-out)]', className)} {...p} />
  </M.Portal>
);
export const DropdownMenuItem = ({ className, ...p }: ComponentProps<typeof M.Item>) => (
  <M.Item className={cn('flex h-9 cursor-pointer select-none items-center gap-2 rounded-md px-2.5 text-sm text-fg outline-none transition-colors transition-fms data-[highlighted]:bg-hover data-[disabled]:text-fg-disabled [&_svg]:size-4 [&_svg]:text-[var(--fms-chrome-muted)]', className)} {...p} />
);
export const DropdownMenuLabel = ({ className, ...p }: ComponentProps<typeof M.Label>) => (
  <M.Label className={cn('px-2.5 py-1.5 text-xs font-semibold text-fg-muted', className)} {...p} />
);
export const DropdownMenuSeparator = () => <M.Separator className="my-1 h-px bg-subtle" />;
