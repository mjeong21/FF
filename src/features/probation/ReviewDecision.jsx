import { useState } from 'react';
import { formatDateTime } from '@/lib/format';
import { ConfirmedMeta, HumanReviewPanel } from '@/components/ai/HumanReviewPanel';
import { StatusPill } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Input, Label, Select, Textarea } from '@/components/ui/Field';
import { peerRoles, reviewOutcomes as outcomes } from './companyCases';

export function ReviewDecision({
  review,
  role,
  ready,
  scorePending,
  disabled,
  update,
  onExtend,
  open,
  onOpenChange,
}) {
  const decision = review.decision;
  const leader = review.evaluators.find((item) => item.role === '리더' && item.submittedAt);
  const unratedCount = leader?.answers.filter((answer) => answer.unrated).length || 0;
  const missingPeers = peerRoles.filter(
    (role) =>
      !review.evaluators.some(
        (item) => item.role === role && (item.submittedAt || item.archivedResponse),
      ),
  );
  return (
    <HumanReviewPanel
      title="소속 본부장 최종 판단"
      role="leader"
      owner={decision?.owner || review.decisionMaker || 'HR 공동 열람'}
      status={
        decision ? (
          <StatusPill tone={decision.outcome === outcomes[0] ? 'success' : 'warning'}>
            {decision.outcome}
          </StatusPill>
        ) : scorePending ? (
          <StatusPill tone="warning">근거 보완 대기</StatusPill>
        ) : (
          <StatusPill tone="info">리더 판단 대기</StatusPill>
        )
      }
      locked={ready && !decision && role !== 'leader'}
      footer={
        ready && !decision && role === 'leader' ? (
          <Button disabled={disabled} onClick={() => onOpenChange(true)}>
            최종 판단 기록
          </Button>
        ) : decision?.outcome === outcomes[2] && role === 'hr' ? (
          <Button variant="secondary" onClick={() => onExtend(decision)}>
            연장 후속 평가 시작
          </Button>
        ) : null
      }
    >
      {leader?.opinion && (
        <div className="rounded-base border border-outline-variant bg-surface-container-low p-3">
          <p className="type-label-md">평가 리더 의견 · {leader.opinion}</p>
          {leader.overallNote && <p className="type-body-sm">{leader.overallNote}</p>}
          {leader.followup && <p className="type-body-sm">{leader.followup}</p>}
        </div>
      )}
      {!decision && ready && missingPeers.length > 0 && (
        <p className="type-body-sm text-on-surface-variant">
          미확인 동료 근거 · {missingPeers.join(' · ')}
        </p>
      )}
      {unratedCount > 0 && (
        <p className="type-body-sm text-on-surface-variant">
          리더 평가 중 판단 근거 부족 {unratedCount}건
        </p>
      )}
      {decision ? (
        <>
          <p className="type-body-sm whitespace-pre-wrap">{decision.note}</p>
          {decision.followup && (
            <p className="type-body-sm">
              {decision.followup} · {decision.date}
            </p>
          )}
          <ConfirmedMeta by={decision.owner} at={formatDateTime(decision.at)} />
        </>
      ) : (
        <p className="type-body-sm text-on-surface-variant">
          {scorePending
            ? '환산 점수에 필요한 평가 근거가 보완되면 최종 판단을 기록할 수 있습니다.'
            : ready
              ? '평가 결과와 근거를 검토한 뒤 결정 사유를 남기세요.'
              : '리더 평가 응답이 제출되면 판단을 기록할 수 있습니다.'}
        </p>
      )}
      {open && ready && role === 'leader' && !decision && (
        <DecisionDialog
          owner={review.decisionMaker}
          onClose={() => onOpenChange(false)}
          onSave={(result) => {
            const decision = { ...result, at: new Date().toISOString() };
            update({ decision, decisionHistory: [...(review.decisionHistory || []), decision] });
            onOpenChange(false);
          }}
        />
      )}
    </HumanReviewPanel>
  );
}

function DecisionDialog({ owner, onClose, onSave }) {
  const [form, setForm] = useState({
    owner: owner || '',
    outcome: '',
    note: '',
    followup: '',
    date: '',
  });
  const needsFollowup = form.outcome === outcomes[1] || form.outcome === outcomes[2];
  const valid =
    form.owner.trim() &&
    form.outcome &&
    form.note.trim() &&
    (!needsFollowup || (form.followup.trim() && form.date));
  const bind = (name) => ({
    id: `decision-${name}`,
    value: form[name],
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title="소속 본부장 최종 판단"
      description="결정권자와 결과를 확인해 시연용 기록을 남깁니다."
      footer={
        <Button
          disabled={!valid}
          onClick={() => onSave(needsFollowup ? form : { ...form, followup: '', date: '' })}
        >
          최종 결정 기록
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <div>
          <Label htmlFor="decision-owner">결정권자</Label>
          <Input {...bind('owner')} readOnly={!!owner} />
        </div>
        <div>
          <Label htmlFor="decision-outcome">결과</Label>
          <Select {...bind('outcome')}>
            <option value="">선택</option>
            {outcomes.map((item) => (
              <option key={item}>{item}</option>
            ))}
          </Select>
        </div>
        <div>
          <Label htmlFor="decision-note">결정 사유</Label>
          <Textarea {...bind('note')} />
        </div>
        {needsFollowup && (
          <>
            <div>
              <Label htmlFor="decision-followup">보완 과제 또는 연장 조건 (처우 제외)</Label>
              <Textarea {...bind('followup')} />
            </div>
            <div>
              <Label htmlFor="decision-date">과제 확인일 또는 연장 종료일</Label>
              <Input type="date" {...bind('date')} />
            </div>
          </>
        )}
      </div>
    </Dialog>
  );
}
