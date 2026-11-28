import { cn } from '@/lib/cn';

export function TableContainer({ className, ...props }) {
  return <div className={cn('overflow-x-auto', className)} {...props} />;
}

export function Table({ className, ...props }) {
  return <table className={cn('w-full border-collapse text-left', className)} {...props} />;
}

export function THead({ className, ...props }) {
  return (
    <thead
      className={cn(
        'border-b border-outline-variant bg-surface-container-low type-label-md text-on-surface-variant',
        className,
      )}
      {...props}
    />
  );
}

export function Th({ className, align = 'left', ...props }) {
  return (
    <th
      scope="col"
      className={cn('h-10 px-4 font-semibold', align === 'right' && 'text-right', className)}
      {...props}
    />
  );
}

export function TBody({ className, ...props }) {
  return <tbody className={cn('divide-y divide-outline-variant', className)} {...props} />;
}

/**
 * table-interactive 행 — onActivate 지정 시 클릭 / Enter / Space 로 활성화
 */
export function Tr({ onActivate, selected = false, className, ...props }) {
  const interactive = typeof onActivate === 'function';
  return (
    <tr
      tabIndex={interactive ? 0 : undefined}
      aria-selected={interactive ? selected : undefined}
      onClick={interactive ? onActivate : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onActivate();
              }
            }
          : undefined
      }
      className={cn(
        interactive && 'cursor-pointer transition-state hover:bg-surface-container-low',
        selected && 'bg-primary-tint/60 hover:bg-primary-tint/60',
        className,
      )}
      {...props}
    />
  );
}

export function Td({ className, align = 'left', ...props }) {
  return (
    <td
      className={cn('h-13 px-4 py-3 type-body-md', align === 'right' && 'text-right', className)}
      {...props}
    />
  );
}
