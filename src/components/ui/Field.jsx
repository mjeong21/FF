import { forwardRef } from 'react';
import { cn } from '@/lib/cn';

const CONTROL =
  'w-full rounded-base border border-outline-variant bg-surface-container-lowest type-body-md text-on-surface placeholder:text-on-surface-variant/70 transition-state focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none disabled:cursor-not-allowed disabled:bg-surface-container-low disabled:text-on-surface-variant aria-invalid:border-error';

export function Label({ required, className, children, ...props }) {
  return (
    <label className={cn('mb-1.5 block type-label-md text-on-surface', className)} {...props}>
      {children}
      {required && (
        <span className="ml-0.5 text-error" aria-hidden>
          *
        </span>
      )}
    </label>
  );
}

export const Input = forwardRef(function Input({ className, ...props }, ref) {
  return <input ref={ref} className={cn(CONTROL, 'h-10 px-3', className)} {...props} />;
});

export const Textarea = forwardRef(function Textarea({ className, rows = 3, ...props }, ref) {
  return (
    <textarea
      ref={ref}
      rows={rows}
      className={cn(CONTROL, 'resize-y px-3 py-2.5', className)}
      {...props}
    />
  );
});

export const Select = forwardRef(function Select({ className, size = 'md', ...props }, ref) {
  return (
    <select
      ref={ref}
      className={cn(CONTROL, size === 'sm' ? 'h-8 w-auto px-2 type-label-md' : 'h-10 px-3', className)}
      {...props}
    />
  );
});

export function HelperText({ error, className, ...props }) {
  return (
    <p
      className={cn('mt-1.5 type-body-sm', error ? 'text-error' : 'text-on-surface-variant', className)}
      {...props}
    />
  );
}
