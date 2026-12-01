import { useState } from 'react';
import { Quote, RotateCcw, Send } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import { toast } from '@/stores/toastStore';
import { Button } from '@/components/ui/Button';
import { Badge, StatusPill } from '@/components/ui/Badge';
import { Checkbox } from '@/components/ui/Checkbox';
import { Input, Label, Textarea } from '@/components/ui/Field';
import { AiDraftPanel } from '@/components/ai/AiDraftPanel';
import { ConfirmedMeta, HumanReviewPanel } from '@/components/ai/HumanReviewPanel';
import { useDeliver, useSaveReview } from './api';
import { PRIORITY, REPORT_STATUS } from './labels';

/** AI 보고서 원본 (읽기 전용) — 기능 흐름 3~4 */
export function AiReport({ report, categories, onOpenRecord }) {
  const d = report.aiDraft;
  return (
    <AiDraftPanel
      title="조직 개선 인사이트 보고서"
      kind="draft"
      source={`AI 원본 · ${report.model}`}
      generatedAt={formatDateTime(report.generatedAt)}
    >
      <p className="type-body-md text-on-surface">{d.summary}</p>

      <section className="flex flex-col gap-2" aria-labelledby="issues-title">
        <h3 id="issues-title" className="type-headline-sm text-on-surface">
          반복 이슈 ({d.commonIssues.length})
        </h3>
        <ul className="flex flex-col gap-2">
          {d.commonIssues.map((issue) => (
            <li
              key={issue.id}
              className="flex flex-col gap-2 rounded-base border border-outline-variant bg-surface-container-lowest p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="type-label-lg text-on-surface">{issue.title}</span>
                <Badge tone="neutral">{categories[issue.category]}</Badge>
                <span className="type-body-sm text-on-surface-variant tabular-nums">
                  {issue.recordIds.length}건
                </span>
              </div>
              <p className="type-body-sm text-on-surface">{issue.description}</p>
              <ul className="flex flex-col gap-1">
                {issue.evidence.map((ev, i) => (
                  <li key={i} className="flex items-start gap-1.5 type-body-sm text-on-surface-variant">
                    <Quote size={14} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
                    <span>
                      {ev.quote}{' '}
                      <button
                        type="button"
                        onClick={() => onOpenRecord(ev.recordId)}
                        className="type-mono-sm text-primary hover:underline"
                      >
                        {ev.recordId}
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>

      <section className="flex flex-col gap-2" aria-labelledby="recs-title">
        <h3 id="recs-title" className="type-headline-sm text-on-surface">
          개선 과제 제안 ({d.recommendations.length})
        </h3>
        <ol className="flex flex-col gap-2">
          {d.recommendations.map((r, i) => (
            <li
              key={r.id}
              className="flex flex-col gap-1 rounded-base border border-outline-variant bg-surface-container-lowest p-3"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="type-label-lg text-on-surface">
                  {i + 1}. {r.title}
                </span>
                <Badge tone="neutral">{PRIORITY[r.priority]}</Badge>
              </div>
              <p className="type-body-sm text-on-surface">{r.description}</p>
              <p className="type-body-sm text-on-surface-variant">
                대상: {r.targetDivision} · 담당: {r.ownerRole}
              </p>
            </li>
          ))}
        </ol>
      </section>

      {d.caveats.length > 0 && (
        <section aria-labelledby="caveats-title">
          <h3 id="caveats-title" className="mb-1 type-label-md text-on-surface">
            해석할 때 주의할 점
          </h3>
          <ul className="list-disc pl-5 type-body-sm text-on-surface-variant">
            {d.caveats.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </section>
      )}
    </AiDraftPanel>
  );
}

const toForm = (hr) => ({
  summary: hr.summary,
  recommendations: hr.recommendations.map((r) => ({ ...r })),
});

/** HR 검토 · 수정 · 리더 전달 — 기능 흐름 5~6 */
export function HrReviewPanel({ report, editable, locked }) {
  const save = useSaveReview();
  const deliver = useDeliver();
  const [form, setForm] = useState(() => toForm(report.hr));
  const delivered = report.status === 'DELIVERED';
  const dirty = JSON.stringify(form) !== JSON.stringify(toForm(report.hr));
  const status = REPORT_STATUS[report.status];
  const canEdit = editable && !delivered;

  const setRec = (id, patch) =>
    setForm((f) => ({
      ...f,
      recommendations: f.recommendations.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    }));

  const resetToAi = () =>
    setForm({
      summary: report.aiDraft.summary,
      recommendations: report.aiDraft.recommendations.map((r) => {
        const prev = form.recommendations.find((x) => x.id === r.id);
        return {
          id: r.id,
          title: r.title,
          description: r.description,
          targetDivision: r.targetDivision,
          owner: prev?.owner ?? `${r.targetDivision} ${r.ownerRole}`,
          due: prev?.due ?? '',
          include: prev?.include ?? true,
        };
      }),
    });

  const onSave = () =>
    save.mutate(form, {
      onSuccess: () => toast('HR 검토 내용을 저장했습니다.'),
      onError: (e) => toast(e.message),
    });

  const onDeliver = () =>
    deliver.mutate(undefined, {
      onSuccess: (r) => toast(`개선 과제 ${r.tasks.filter((t) => t.reportId === r.report.id).length}건을 리더에게 전달했습니다.`),
      onError: (e) => toast(e.message),
    });

  const selected = form.recommendations.filter((r) => r.include);

  return (
    <HumanReviewPanel
      title="HR 검토 및 수정"
      role="hr"
      owner="박서연 HR 매니저"
      status={<StatusPill tone={status.tone}>{status.label}</StatusPill>}
      locked={locked && !delivered}
      footer={
        canEdit && (
          <>
            <Button variant="ghost" size="sm" leftIcon={RotateCcw} onClick={resetToAi}>
              AI 초안으로 되돌리기
            </Button>
            <Button variant="secondary" onClick={onSave} loading={save.isPending} disabled={!dirty}>
              검토 내용 저장
            </Button>
            <Button
              leftIcon={Send}
              onClick={onDeliver}
              loading={deliver.isPending}
              disabled={dirty || report.status !== 'HR_REVIEWED' || !selected.length}
              title={dirty ? '검토 내용을 먼저 저장해 주세요.' : undefined}
            >
              리더에게 개선 과제 전달 ({selected.length})
            </Button>
          </>
        )
      }
    >
      <div>
        <Label htmlFor="hr-summary">리더에게 전달할 요약</Label>
        <Textarea
          id="hr-summary"
          rows={4}
          className="type-body-sm"
          value={form.summary}
          disabled={!canEdit}
          onChange={(e) => setForm((f) => ({ ...f, summary: e.target.value }))}
        />
      </div>

      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1.5 type-label-md text-on-surface">
          전달할 개선 과제 — 포함할 과제를 고르고 담당자와 기한을 정해 주세요
        </legend>
        {form.recommendations.map((r, i) => (
          <div
            key={r.id}
            className="flex flex-col gap-2 rounded-base border border-outline-variant bg-surface-container-low p-3"
          >
            <label className="flex items-center gap-2 type-label-lg text-on-surface">
              <Checkbox
                checked={r.include}
                disabled={!canEdit}
                onChange={(e) => setRec(r.id, { include: e.target.checked })}
              />
              과제 {i + 1}
              <span className="type-body-sm font-normal text-on-surface-variant">· {r.targetDivision}</span>
            </label>
            <Input
              aria-label={`과제 ${i + 1} 제목`}
              value={r.title}
              disabled={!canEdit}
              onChange={(e) => setRec(r.id, { title: e.target.value })}
            />
            <Textarea
              aria-label={`과제 ${i + 1} 내용`}
              rows={2}
              className="type-body-sm"
              value={r.description}
              disabled={!canEdit}
              onChange={(e) => setRec(r.id, { description: e.target.value })}
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div>
                <Label htmlFor={`owner-${r.id}`}>담당 리더</Label>
                <Input
                  id={`owner-${r.id}`}
                  value={r.owner}
                  disabled={!canEdit}
                  onChange={(e) => setRec(r.id, { owner: e.target.value })}
                />
              </div>
              <div>
                <Label htmlFor={`due-${r.id}`} required={r.include && canEdit}>
                  기한
                </Label>
                <Input
                  id={`due-${r.id}`}
                  type="date"
                  value={r.due}
                  disabled={!canEdit}
                  onChange={(e) => setRec(r.id, { due: e.target.value })}
                />
              </div>
            </div>
          </div>
        ))}
      </fieldset>

      {delivered && <ConfirmedMeta by="박서연 HR 매니저" at={formatDateTime(report.deliveredAt)} />}
      {!delivered && report.hr.reviewedAt && (
        <p className="type-body-sm text-on-surface-variant">
          마지막 저장 <span className="type-mono-sm">{formatDateTime(report.hr.reviewedAt)}</span>
        </p>
      )}
    </HumanReviewPanel>
  );
}
