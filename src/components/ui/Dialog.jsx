import * as RD from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '@/lib/cn';

const WIDTHS = { sm: 'max-w-[400px]', md: 'max-w-[560px]', lg: 'max-w-[720px]' };

/** SPEC §7.7 Dialog — 포커스 트랩 / ESC / 포커스 복귀는 Radix 기본 동작 */
export function Dialog({ open, onOpenChange, title, description, size = 'md', children, footer }) {
  return (
    <RD.Root open={open} onOpenChange={onOpenChange}>
      <RD.Portal>
        <RD.Overlay className="fixed inset-0 z-40 bg-inverse-surface/40 animate-surface-enter" />
        <RD.Content
          className={cn(
            'fixed top-1/2 left-1/2 z-50 max-h-[85vh] w-[calc(100vw-48px)] -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-md border border-outline-variant bg-surface-container-lowest p-6 shadow-sm focus:outline-none',
            WIDTHS[size],
          )}
        >
          <div className="mb-4 flex items-start justify-between gap-4">
            <div className="flex flex-col gap-1">
              <RD.Title className="type-headline-md text-on-surface">{title}</RD.Title>
              <RD.Description
                className={description ? 'type-body-sm text-on-surface-variant' : 'sr-only'}
              >
                {description || title}
              </RD.Description>
            </div>
            <RD.Close
              aria-label="닫기"
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-base text-on-surface-variant transition-state hover:bg-surface-container-low"
            >
              <X size={18} strokeWidth={1.75} aria-hidden />
            </RD.Close>
          </div>
          {children}
          {footer && (
            <div className="mt-6 flex justify-end gap-2 border-t border-outline-variant pt-4">
              {footer}
            </div>
          )}
        </RD.Content>
      </RD.Portal>
    </RD.Root>
  );
}
