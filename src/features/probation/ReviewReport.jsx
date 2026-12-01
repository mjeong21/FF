import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Label, Select, Textarea } from '@/components/ui/Field';
import { formatDate } from '@/lib/format';
import { referenceTypes } from './companyCases';
import { unratedLabel } from './assessmentScale';

function leaderSummary(target, review, score) {
  const leader = review.evaluators.find((item) => item.role === '리더' && item.submittedAt);
  const outstanding = review.evaluators.filter(
    (item) => !item.submittedAt && !item.archivedResponse,
  );
  const results = review.criteria
    .filter((item) => item.role === '리더')
    .map((item, index) => {
      const answer = leader?.answers[index];
      if (answer?.unrated) return `- ${item.title} · ${unratedLabel} · ${answer.comment}`;
      return answer?.score
        ? `- ${item.title} ${answer.score}/5${answer.comment ? ` · ${answer.comment}` : ''}`
        : null;
    })
    .filter(Boolean);
  const notes = (review.references || []).filter(
    (item) => item.status === '완료' && item.note && referenceTypes.slice(0, 4).includes(item.type),
  );
  return [
    `${target.name} 수습평가 · 결정권자 검토용`,
    `직무 ${target.position} · 결정 기한 ${formatDate(review.decisionDue)}`,
    `리더 의견 ${leader?.opinion || '미확인'}`,
    ...results,
    score === null
      ? leader && review.useCutoff
        ? '환산 점수 보류 · 평가 근거 보완 필요'
        : '환산 점수 없음'
      : `리더 환산 ${score.toFixed(2)}/100 · 통과선 ${review.cutoff}점`,
    ...notes.map((item) => `- ${item.title} · ${item.note}`),
    ...outstanding.map((item) => `- 미회신 · ${item.role}`),
    review.decision
      ? `본부장 결정 · ${review.decision.outcome} · ${review.decision.note || '자료에 사유 없음'}`
      : '본부장 결정 대기',
  ].join('\n');
}

function feedbackSummary(target, decision) {
  if (!decision) return '';
  return [
    `${target.name}님 수습평가 피드백`,
    `결과 · ${decision.outcome}`,
    decision.followup && `보완 과제·후속 조건 · ${decision.followup}`,
    decision.date && `후속 일자 · ${formatDate(decision.date)}`,
    '',
    '공유할 피드백은 담당자가 사례와 표현을 확인한 후 작성해 주세요.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function ReviewReport({ target, review, score, onClose }) {
  const [kind, setKind] = useState('leader');
  const [draft, setDraft] = useState(() => leaderSummary(target, review, score));
  const [status, setStatus] = useState('');
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="lg"
      title="결과 공유 초안"
      description="검토할 초안을 작성하고 복사할 수 있습니다."
      footer={
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(draft);
              setStatus('초안을 복사했습니다.');
            } catch {
              setStatus('복사할 수 없습니다. 초안 영역에서 텍스트를 선택해 주세요.');
            }
          }}
        >
          초안 복사
        </Button>
      }
    >
      <div className="flex flex-col gap-2">
        <Label htmlFor="report-kind">공유 대상</Label>
        <Select
          id="report-kind"
          value={kind}
          onChange={(event) => {
            setKind(event.target.value);
            setStatus('');
            setDraft(
              event.target.value === 'leader'
                ? leaderSummary(target, review, score)
                : feedbackSummary(target, review.decision),
            );
          }}
        >
          <option value="leader">결정권자용 근거 정리</option>
          {review.decision && <option value="feedback">대상자용 피드백</option>}
        </Select>
        <Label htmlFor="report-text">공유 초안</Label>
        <Textarea
          id="report-text"
          rows={13}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
        {status && (
          <p role="status" className="type-body-sm">
            {status}
          </p>
        )}
      </div>
    </Dialog>
  );
}
