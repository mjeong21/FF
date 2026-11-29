import { cn } from '@/lib/cn';

/** card-elevated 기본 카드 — SPEC §7.3 */
export function Card({
  as: Tag = 'article',
  interactive = false,
  padded = true,
  className,
  ...props
}) {
  return (
    <Tag
      className={cn(
        'rounded-md border border-outline-variant bg-surface-container-lowest',
        padded && 'p-6',
        interactive &&
          'cursor-pointer transition-state hover:border-outline hover:bg-surface-container-low',
        className,
      )}
      {...props}
    />
  );
}

export function CardHeader({
  title,
  description,
  actions,
  as: Heading = 'h2',
  className,
  children,
}) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-x-4 gap-y-2', className)}>
      <div className="flex min-w-0 flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <Heading className="type-headline-sm text-on-surface">{title}</Heading>
          {children}
        </div>
        {description && <p className="type-body-sm text-on-surface-variant">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** card-action 하단 액션 영역 */
export function CardFooter({ className, ...props }) {
  return (
    <div
      className={cn(
        'mt-4 flex flex-wrap items-center justify-end gap-2 border-t border-outline-variant pt-4',
        className,
      )}
      {...props}
    />
  );
}

/** card-interactive-2 (KPI 카드) */
export function KpiCard({ label, value, badge, description, className }) {
  return (
    <Card className={cn('flex h-full flex-col justify-between gap-2 p-5', className)}>
      <div className="flex items-center justify-between gap-2">
        <span className="type-label-md text-on-surface-variant">{label}</span>
        {badge}
      </div>
      <div className="type-display-lg text-on-surface tabular-nums">{value}</div>
      {description && <p className="type-body-sm text-on-surface-variant">{description}</p>}
    </Card>
  );
}
