import { Lock, ShieldCheck, UserCheck } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';
import { ROLES } from '@/lib/constants';

const ROLE_BADGE = {
  hr: 'HR 담당자 검토',
  leader: '현업 리더 최종 판단',
};

/**
 * SPEC §8.3 — 사람 검토 영역. AI 색상을 쓰지 않는 흰 카드.
 * @param {{
 *   title: string, role: 'hr'|'leader', owner?: string, status?: any,
 *   locked?: boolean, footer?: any, className?: string, children?: any, headingAs?: string
 * }} props
 * locked: 현재 사용자 역할로는 입력할 수 없는 상태 (읽기 전용 + 안내)
 */
export function HumanReviewPanel({
  title,
  role,
  owner,
  status,
  locked = false,
  footer,
  className,
  headingAs: Heading = 'h3',
  children,
}) {
  return (
    <article
      className={cn(
        'flex h-full flex-col justify-between gap-4 rounded-md border border-outline-variant bg-surface-container-lowest p-6',
        className,
      )}
    >
      <div className="flex flex-col gap-3">
        <header className="flex flex-wrap items-center justify-between gap-2">
          <Heading className="type-headline-sm text-on-surface">{title}</Heading>
          {status}
        </header>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral" icon={role === 'leader' ? ShieldCheck : UserCheck}>
            {ROLE_BADGE[role]}
          </Badge>
          {owner && <span className="type-body-sm text-on-surface-variant">{owner}</span>}
        </div>
        {children}
        {locked && (
          <p className="flex items-center gap-1.5 type-body-sm text-on-surface-variant">
            <Lock size={14} strokeWidth={1.75} aria-hidden />
            {ROLES[role].label} 모드에서 입력할 수 있습니다. 헤더에서 역할을 전환하세요.
          </p>
        )}
      </div>
      {footer && (
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-outline-variant pt-4">
          {footer}
        </div>
      )}
    </article>
  );
}

/** 확정된 기록 메타 (확정자 · 확정 일시) */
export function ConfirmedMeta({ by, at }) {
  return (
    <p className="type-body-sm text-on-surface-variant">
      {by} 확정 · <span className="type-mono-sm tabular-nums">{at}</span>
    </p>
  );
}
