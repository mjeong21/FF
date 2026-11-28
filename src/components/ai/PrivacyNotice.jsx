import { Lock, ShieldCheck } from 'lucide-react';
import { Tooltip } from '@/components/ui/Tooltip';

export const PRIVACY_TEXT =
  '이 화면에는 민감한 인사 정보가 포함되어 있습니다. 열람 기록이 저장되며, 업무 목적 외 사용을 금합니다.';

/** SPEC §8.4 — 헤더용 컴팩트 변형. 포커스/호버 시 전체 안내 문구 표시 */
export function PrivacyChip({ label }) {
  return (
    <Tooltip content={PRIVACY_TEXT} side="bottom">
      <button
        type="button"
        className="inline-flex h-7 items-center gap-1.5 rounded-full border border-outline-variant bg-surface-container-low px-2.5 type-label-md text-on-surface-variant transition-state hover:bg-surface-container"
      >
        <Lock size={14} strokeWidth={1.75} className="text-primary" aria-hidden />
        {label}
      </button>
    </Tooltip>
  );
}

/** SPEC §8.4 — 섹션 상단 배너형 */
export function PrivacyNotice({ children = PRIVACY_TEXT }) {
  return (
    <div className="flex items-start gap-3 rounded-base border border-outline-variant bg-surface-container-low px-4 py-3">
      <ShieldCheck
        size={18}
        strokeWidth={1.75}
        className="mt-0.5 shrink-0 text-on-surface-variant"
        aria-hidden
      />
      <p className="type-body-sm text-on-surface-variant">{children}</p>
    </div>
  );
}
