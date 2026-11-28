import { AlertCircle, Inbox } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Button } from './Button';

export function Skeleton({ className }) {
  return (
    <div
      aria-hidden
      className={cn(
        'animate-pulse rounded-base bg-surface-container motion-reduce:animate-none',
        className,
      )}
    />
  );
}

export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-6" role="status" aria-label="불러오는 중">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-36 rounded-md" />
        ))}
      </div>
      <Skeleton className="h-64 rounded-md" />
      <Skeleton className="h-80 rounded-md" />
    </div>
  );
}

export function EmptyState({ icon: Icon = Inbox, title, description, action, className }) {
  return (
    <div className={cn('flex flex-col items-center gap-2 px-6 py-10 text-center', className)}>
      <Icon size={40} strokeWidth={1.5} className="text-outline" aria-hidden />
      <h3 className="type-headline-sm text-on-surface">{title}</h3>
      {description && (
        <p className="max-w-sm type-body-md text-on-surface-variant">{description}</p>
      )}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function ErrorBanner({ message = '데이터를 불러오지 못했습니다.', onRetry }) {
  return (
    <div
      role="alert"
      className="flex items-center justify-between gap-4 rounded-base bg-error-container px-4 py-3 text-on-error-container"
    >
      <span className="flex items-center gap-2 type-body-md">
        <AlertCircle size={18} strokeWidth={1.75} aria-hidden />
        {message}
      </span>
      {onRetry && (
        <Button size="sm" variant="secondary" onClick={onRetry}>
          다시 시도
        </Button>
      )}
    </div>
  );
}

/** 쿼리 상태(로딩/에러)를 공통 처리 */
export function QueryBoundary({ query, children }) {
  if (query.isPending) return <PageSkeleton />;
  if (query.isError) return <ErrorBanner onRetry={() => query.refetch()} />;
  return children(query.data);
}
