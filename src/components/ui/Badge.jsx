import { cn } from '@/lib/cn';

export const TONES = {
  success: 'bg-success-container text-on-success-container',
  warning: 'bg-warning-container text-on-warning-container',
  error: 'bg-error-container text-on-error-container',
  info: 'bg-info-container text-on-info-container',
  ai: 'bg-ai-container text-on-ai-container',
  neutral: 'bg-surface-container text-on-surface-variant',
  primary: 'bg-primary-tint text-on-primary-tint',
};

const DOTS = {
  success: 'bg-success',
  warning: 'bg-warning',
  error: 'bg-error',
  info: 'bg-info',
  ai: 'bg-ai',
  neutral: 'bg-outline',
  primary: 'bg-primary',
};

/** 태그형 배지 (rounded-sm) — SPEC §7.2 */
export function Badge({ tone = 'neutral', icon: Icon, className, children, ...props }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1 rounded-sm px-2 type-label-md whitespace-nowrap',
        TONES[tone],
        className,
      )}
      {...props}
    >
      {Icon && <Icon size={14} strokeWidth={1.75} aria-hidden />}
      {children}
    </span>
  );
}

/** 상태 pill (rounded-full) — 색 + 텍스트 이중 표현 */
export function StatusPill({ tone = 'neutral', icon: Icon, dot = false, className, children }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 shrink-0 items-center gap-1.5 rounded-full px-2.5 type-label-md whitespace-nowrap',
        TONES[tone],
        className,
      )}
    >
      {dot && <span className={cn('size-1.5 rounded-full', DOTS[tone])} aria-hidden />}
      {Icon && <Icon size={14} strokeWidth={1.75} aria-hidden />}
      {children}
    </span>
  );
}

/** 숫자 배지 */
export function BadgeNumeric({ count, className }) {
  if (!count) return null;
  return (
    <span
      className={cn(
        'inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-error px-1.5 type-label-md text-on-error tabular-nums',
        className,
      )}
    >
      {count > 99 ? '99+' : count}
    </span>
  );
}

export function BadgeDot({ tone = 'neutral', label, className }) {
  return (
    <span
      role="img"
      aria-label={label}
      className={cn('inline-block size-2 shrink-0 rounded-full', DOTS[tone], className)}
    />
  );
}
