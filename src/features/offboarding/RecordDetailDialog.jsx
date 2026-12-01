import { Quote } from 'lucide-react';
import { formatDate, formatDateTime } from '@/lib/format';
import { Badge } from '@/components/ui/Badge';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, ErrorBanner, Skeleton } from '@/components/ui/States';
import { AiDraftPanel } from '@/components/ai/AiDraftPanel';
import { PrivacyNotice } from '@/components/ai/PrivacyNotice';
import { useRecordDetail } from './api';

/** 퇴사 기록 상세 — 익명화된 정리본 + AI 분류 결과 */
export function RecordDetailDialog({ recordId, categories, onClose }) {
  const q = useRecordDetail(recordId);
  const d = q.data;

  return (
    <Dialog
      open={Boolean(recordId)}
      onOpenChange={(o) => !o && onClose()}
      size="lg"
      title={recordId ?? ''}
      description={
        d ? `${d.record.division} ${d.record.team} · ${d.record.tenure} · 퇴사 ${formatDate(d.record.exitDate)}` : undefined
      }
    >
      {q.isPending && <Skeleton className="h-64" />}
      {q.isError && <ErrorBanner message={q.error.message} onRetry={() => q.refetch()} />}
      {d && (
        <div className="flex flex-col gap-4">
          {d.analysis ? (
            <AiDraftPanel
              title="AI 분류 결과"
              kind="analysis"
              headingAs="h3"
              generatedAt={formatDateTime(d.analysis.analyzedAt)}
              footnote={false}
            >
              <div className="flex flex-wrap items-center gap-1">
                <Badge tone="ai">주 사유 · {categories[d.analysis.primaryCategory]}</Badge>
                {d.analysis.categories.map((c) => (
                  <Badge key={c} tone="neutral">
                    {categories[c]}
                  </Badge>
                ))}
              </div>
              <p className="type-body-md text-on-surface">본인이 밝힌 이유: {d.analysis.statedReason}</p>
              <ul className="flex flex-col gap-1">
                {d.analysis.issues.map((i, idx) => (
                  <li
                    key={idx}
                    className="flex flex-col gap-1 rounded-base border border-outline-variant bg-surface-container-lowest p-3"
                  >
                    <span className="type-label-md text-on-surface">
                      {categories[i.category]} · {i.summary}
                    </span>
                    <span className="flex items-start gap-1.5 type-body-sm text-on-surface-variant">
                      <Quote size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
                      {i.quote}
                    </span>
                  </li>
                ))}
              </ul>
              {d.analysis.suggestions.length > 0 && (
                <div>
                  <h4 className="mb-1 type-label-md text-on-surface">퇴사자가 직접 제안한 개선안</h4>
                  <ul className="list-disc pl-5 type-body-sm text-on-surface">
                    {d.analysis.suggestions.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ul>
                </div>
              )}
            </AiDraftPanel>
          ) : (
            <p className="type-body-sm text-on-surface-variant">
              {d.summary ? '아직 AI 분석 전입니다.' : '인터뷰를 하지 않은 기록이라 분석 대상이 아닙니다.'}
            </p>
          )}

          <section aria-labelledby="summary-title" className="flex flex-col gap-2">
            <h3 id="summary-title" className="type-headline-sm text-on-surface">
              퇴사 인터뷰 정리본
            </h3>
            <PrivacyNotice>
              리더 공유용 정리본만 표시합니다. 사람 이름은 역할로 바꿔 표시하며, 인터뷰 원문은 이 화면에서 볼 수
              없습니다.
            </PrivacyNotice>
            {d.summary ? (
              <pre className="max-h-80 overflow-y-auto rounded-base border border-outline-variant bg-surface-container-low p-4 font-sans type-body-sm whitespace-pre-wrap text-on-surface">
                {d.summary}
              </pre>
            ) : (
              <EmptyState title="인터뷰 기록이 없습니다" description="계약 종료 등으로 퇴사 인터뷰를 하지 않았습니다." />
            )}
          </section>
        </div>
      )}
    </Dialog>
  );
}
