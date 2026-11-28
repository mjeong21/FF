import { Sparkles } from 'lucide-react';
import { cn } from '@/lib/cn';
import { Badge } from '@/components/ui/Badge';

const KIND_LABEL = {
  analysis: 'AI 분석 결과',
  draft: 'AI 생성 초안',
};

export const AI_DISCLAIMER = 'AI가 생성한 초안입니다. 최종 판단은 담당자가 검토 후 확정합니다.';

/**
 * SPEC §8.2 — AI 산출물은 반드시 이 컨테이너 안에서 표시한다.
 * @param {{
 *   title: string, kind?: 'analysis'|'draft', generatedAt?: string, source?: string,
 *   actions?: any, aside?: any, footnote?: string|false, as?: string, headingAs?: string,
 *   className?: string, children?: any
 * }} props
 */
export function AiDraftPanel({
  title,
  kind = 'analysis',
  generatedAt,
  source,
  actions,
  aside,
  footnote = AI_DISCLAIMER,
  as: Tag = 'article',
  headingAs: Heading = 'h2',
  className,
  children,
}) {
  return (
    <Tag
      className={cn(
        'flex flex-col gap-4 rounded-md border border-l-4 border-ai/20 border-l-ai bg-ai-container/60 p-5',
        className,
      )}
    >
      <header className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <Sparkles size={18} strokeWidth={1.75} className="shrink-0 text-ai" aria-hidden />
            <Heading className="type-headline-sm text-on-surface">{title}</Heading>
            <Badge tone="ai" className="border border-ai/20 bg-surface-container-lowest">
              {KIND_LABEL[kind]}
            </Badge>
          </div>
          {(generatedAt || source) && (
            <p className="flex flex-wrap items-center gap-x-2 type-body-sm text-on-surface-variant">
              {source && <span>{source}</span>}
              {source && generatedAt && <span aria-hidden>·</span>}
              {generatedAt && (
                <span className="type-mono-sm tabular-nums">생성 {generatedAt}</span>
              )}
            </p>
          )}
        </div>
        {(actions || aside) && (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            {aside}
            {actions}
          </div>
        )}
      </header>

      {children}

      {footnote && <p className="type-body-sm text-on-ai-container">{footnote}</p>}
    </Tag>
  );
}

/** AI 패널 내부의 근거 항목 — 문장 + 출처 */
export function EvidenceItem({ icon: Icon, iconClassName, title, evidence, status, className }) {
  return (
    <div
      className={cn(
        'flex items-start justify-between gap-4 rounded-base border border-outline-variant bg-surface-container-lowest p-3',
        className,
      )}
    >
      <div className="flex min-w-0 items-start gap-2">
        {Icon && (
          <Icon
            size={18}
            strokeWidth={1.75}
            className={cn('mt-0.5 shrink-0', iconClassName)}
            aria-hidden
          />
        )}
        <div className="min-w-0">
          <div className="type-label-md text-on-surface">{title}</div>
          {evidence && (
            <div className="mt-0.5 type-body-sm text-on-surface-variant">근거: {evidence}</div>
          )}
        </div>
      </div>
      {status}
    </div>
  );
}
