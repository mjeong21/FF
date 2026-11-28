import { forwardRef } from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/cn';

const VARIANTS = {
  primary: 'bg-primary text-on-primary hover:bg-primary-container dark:hover:opacity-90',
  secondary:
    'bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low',
  tonal: 'bg-primary-tint text-on-primary-tint hover:bg-secondary-container',
  ghost: 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface',
  danger: 'bg-error text-on-error hover:opacity-90',
  ai: 'bg-ai text-on-ai hover:opacity-90',
};

const SIZES = {
  sm: 'h-8 px-3 gap-1.5 type-label-md',
  md: 'h-10 px-4 gap-2 type-label-lg',
  lg: 'h-12 px-5 gap-2 type-label-lg',
};

const ICON_SIZES = { sm: 'size-8', md: 'size-10', lg: 'size-12' };

/**
 * SPEC §7.1 Button
 * @param {{ variant?: 'primary'|'secondary'|'tonal'|'ghost'|'danger'|'ai', size?: 'sm'|'md'|'lg', leftIcon?: any, rightIcon?: any, loading?: boolean }} props
 */
export const Button = forwardRef(function Button(
  {
    variant = 'primary',
    size = 'md',
    leftIcon: LeftIcon,
    rightIcon: RightIcon,
    loading = false,
    disabled,
    className,
    children,
    type = 'button',
    ...props
  },
  ref,
) {
  const iconSize = size === 'sm' ? 16 : 18;
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-base whitespace-nowrap transition-state disabled:pointer-events-none disabled:opacity-40',
        VARIANTS[variant],
        SIZES[size],
        className,
      )}
      {...props}
    >
      {loading ? (
        <Loader2 size={iconSize} strokeWidth={1.75} className="animate-spin" aria-hidden />
      ) : (
        LeftIcon && <LeftIcon size={iconSize} strokeWidth={1.75} aria-hidden />
      )}
      {children}
      {RightIcon && !loading && <RightIcon size={iconSize} strokeWidth={1.75} aria-hidden />}
    </button>
  );
});

/** 아이콘 단독 버튼 — aria-label 필수 */
export const IconButton = forwardRef(function IconButton(
  { icon: Icon, label, variant = 'ghost', size = 'md', className, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label={label}
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-base transition-state disabled:pointer-events-none disabled:opacity-40',
        VARIANTS[variant],
        ICON_SIZES[size],
        className,
      )}
      {...props}
    >
      <Icon size={size === 'sm' ? 16 : 20} strokeWidth={1.75} aria-hidden />
    </button>
  );
});
