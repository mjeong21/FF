import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { Input, Label, Select, Textarea } from '@/components/ui/Field';
import { Checkbox } from '@/components/ui/Checkbox';
import { ConfirmedMeta } from '@/components/ai/HumanReviewPanel';
import { formatDateTime } from '@/lib/format';
import {
  canSupplementScore,
  isRating,
  ratingOptions,
  ratingQuestion,
  unratedLabel,
} from './assessmentScale';
import {
  leaderQuestions,
  normalizeQuestionSource,
  peerOptions,
  peerRoles,
  questionRoles as roles,
  reviewOutcomes,
} from './companyCases';

export const now = () => new Date().toISOString();

const sourcePurpose = {
  goals: '이번 수습 목표와 업무 근거',
  job: '이 직무에서 기대하는 업무',
  competency: '직무별로 확인할 역량',
  history: '같은 직무에서 사용한 평가 기준',
  attendance: 'HR이 확인할 근태 근거',
  standard: '회사 공통 리더 항목 5개',
};

const defaultRoles = ['리더', ...peerRoles];

function initialSources(review, history, suggestions) {
  const recommended = [history, ...suggestions].filter(Boolean).map(normalizeQuestionSource);
  const known = new Map(recommended.map((source) => [source.name, source]));
  const previous = review.sources.map(normalizeQuestionSource);
  const saved = new Map(previous.map((source) => [source.name, source]));
  return [...new Set([...recommended.map((source) => source.name), ...saved.keys()])].map(
    (name) => ({
      id: crypto.randomUUID(),
      source: { ...known.get(name), ...saved.get(name) },
      selected: known.get(name)?.kind === 'standard' || !previous.length || saved.has(name),
    }),
  );
}

export function GenerationDialog({
  review,
  history,
  savedSources,
  onClose,
  onGenerate,
  busy,
  error,
}) {
  const [entries, setEntries] = useState(() => initialSources(review, history, savedSources));
  const [questionRoles, setQuestionRoles] = useState(() =>
    review.questionRoles?.length ? review.questionRoles : defaultRoles,
  );
  const [confirmed, setConfirmed] = useState(false);
  const hasLeader = questionRoles.includes('리더');
  const hasHR = questionRoles.includes('HR');
  const sources = entries.filter((entry) => entry.selected).map((entry) => entry.source);
  const activeSources = sources.filter(
    (source) => hasLeader || (hasHR && source.kind === 'attendance'),
  );
  const hasCustom = sources.some(
    (source) => source.text.trim() && !['standard', 'attendance'].includes(source.kind),
  );
  const ready =
    confirmed &&
    questionRoles.length &&
    activeSources.every((source) => source.name.trim() && source.text.trim());
  const changeEntry = (id, patch) =>
    setEntries((previous) =>
      previous.map((entry) => (entry.id === id ? { ...entry, ...patch } : entry)),
    );
  const addSource = () => {
    setEntries((previous) => [
      ...previous,
      {
        id: crypto.randomUUID(),
        selected: true,
        source: { name: '', text: '', kind: 'custom' },
      },
    ]);
    setConfirmed(false);
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
      size="lg"
      title="평가 질문 만들기"
      description="질문을 보낼 역할과 참고할 자료를 선택하세요. 실제 평가자는 기준 승인 후 지정합니다."
      footer={
        <Button
          variant="ai"
          loading={busy}
          disabled={!ready}
          onClick={() =>
            onGenerate(
              sources
                .filter((source) => source.name.trim() && source.text.trim())
                .map((source) => ({
                  ...source,
                  name: source.name.trim(),
                  text: source.text.trim(),
                })),
              questionRoles,
            )
          }
        >
          {busy ? '질문 만드는 중…' : '질문 초안 만들기'}
        </Button>
      }
    >
      <fieldset disabled={busy} className="flex flex-col gap-5">
        <div>
          <h4 className="mb-2 type-label-lg text-on-surface">질문을 만들 역할</h4>
          <div className="flex flex-wrap gap-3">
            {roles.map((role) => (
              <label key={role} className="flex items-center gap-2 type-body-sm">
                <Checkbox
                  checked={questionRoles.includes(role)}
                  onChange={(event) =>
                    setQuestionRoles((previous) =>
                      event.target.checked
                        ? [...previous, role]
                        : previous.filter((item) => item !== role),
                    )
                  }
                />
                {role}
              </label>
            ))}
          </div>
          <p className="mt-2 type-body-sm text-on-surface-variant">
            리더는 직무 맞춤 질문을, 동료는 회사 표준 문항을 받습니다. HR은 근태 근거를 확인합니다.
          </p>
        </div>
        {(hasLeader || hasHR) && (
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="type-label-lg text-on-surface">참고 자료</h4>
              <Button variant="secondary" size="sm" onClick={addSource}>
                자료 직접 추가
              </Button>
            </div>
            <p className="type-body-sm text-on-surface-variant">
              {hasLeader && !hasCustom
                ? '직무 자료를 선택하면 맞춤 질문을 만듭니다. 자료가 없으면 회사 기본 문항을 사용합니다.'
                : '필요한 자료는 체크만 하세요. 원문 입력은 새 자료를 추가할 때만 필요합니다.'}
            </p>
            {entries.map(({ id, source, selected }) => {
              if (source.kind === 'custom') {
                return (
                  <div
                    key={id}
                    className="flex flex-col gap-2 rounded-base border border-outline-variant p-3"
                  >
                    <Label htmlFor={`source-name-${id}`}>자료 이름</Label>
                    <Input
                      id={`source-name-${id}`}
                      value={source.name}
                      placeholder="예: 3주 차 수습 목표"
                      onChange={(event) => {
                        changeEntry(id, { source: { ...source, name: event.target.value } });
                        setConfirmed(false);
                      }}
                    />
                    <Label htmlFor={`source-text-${id}`}>평가에 참고할 내용</Label>
                    <Textarea
                      id={`source-text-${id}`}
                      rows={2}
                      value={source.text}
                      placeholder="관련 목표나 확인할 업무 사례만 적어 주세요."
                      onChange={(event) => {
                        changeEntry(id, { source: { ...source, text: event.target.value } });
                        setConfirmed(false);
                      }}
                    />
                    <Button
                      variant="ghost"
                      size="sm"
                      className="self-end"
                      onClick={() =>
                        setEntries((previous) => previous.filter((entry) => entry.id !== id))
                      }
                    >
                      추가 자료 삭제
                    </Button>
                  </div>
                );
              }
              return (
                <div key={id} className="rounded-base border border-outline-variant px-3 py-2">
                  <label className="flex items-start gap-2">
                    <Checkbox
                      checked={selected}
                      disabled={source.kind === 'standard'}
                      onChange={(event) => changeEntry(id, { selected: event.target.checked })}
                    />
                    <span>
                      <span className="block type-label-md">{source.name}</span>
                      <span className="block type-body-sm text-on-surface-variant">
                        {sourcePurpose[source.kind] || '질문 생성 참고'}
                      </span>
                    </span>
                  </label>
                  <details className="mt-1 ml-6 type-body-sm text-on-surface-variant">
                    <summary className="cursor-pointer select-none">내용 보기</summary>
                    {source.file && <p className="my-1 break-all">{source.file}</p>}
                    <p className="mt-1 whitespace-pre-wrap">{source.text}</p>
                  </details>
                </div>
              );
            })}
          </div>
        )}
        <label className="flex items-start gap-2 type-body-sm text-on-surface-variant">
          <Checkbox checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          가명·가공 시연 자료임을 확인했습니다.
        </label>
        {error && (
          <p role="alert" className="type-body-sm text-error">
            {error}
          </p>
        )}
      </fieldset>
    </Dialog>
  );
}

export function CriteriaDialog({ review: initialReview, readOnly, approving, onClose, onConfirm }) {
  const [review, update] = useState(initialReview);
  const leaderItems = review.criteria.filter((item) => item.role === '리더');
  const validCutoff =
    review.cutoff !== '' &&
    Number.isFinite(Number(review.cutoff)) &&
    Number(review.cutoff) >= 0 &&
    Number(review.cutoff) <= 100;
  const validWeights =
    leaderItems.length &&
    leaderItems.every(
      (item) =>
        item.weight !== '' && Number.isFinite(Number(item.weight)) && Number(item.weight) >= 0,
    ) &&
    Math.abs(leaderItems.reduce((sum, item) => sum + Number(item.weight), 0) - 100) <= 0.0001;
  const duplicate = (field) => {
    const keys = review.criteria
      .map((item) => {
        const value = item[field]
          ?.normalize('NFKC')
          .toLowerCase()
          .replace(/[\p{P}\s]/gu, '');
        return value ? `${item.role}:${value}` : null;
      })
      .filter(Boolean);
    return new Set(keys).size !== keys.length;
  };
  const hasDuplicates = duplicate('title') || duplicate('question');
  const canConfirm =
    (review.decisionMaker || review.approver.trim()) &&
    review.criteria.length &&
    leaderItems.length &&
    review.criteria.every((item) => item.role && item.title.trim() && item.question?.trim()) &&
    !hasDuplicates &&
    (!review.useCutoff || (validCutoff && validWeights));
  const patch = (changes) => update((previous) => ({ ...previous, ...changes }));
  const submit = () => {
    const approver = review.decisionMaker || review.approver.trim();
    const confirm = approving;
    onConfirm({
      criteria: review.criteria,
      approver,
      useCutoff: review.useCutoff,
      cutoff: review.cutoff,
      cutoffNote: review.cutoffNote,
      confirmed: confirm,
      pendingApproval: !confirm,
      ...(confirm ? { confirmedAt: now() } : { submittedForApprovalAt: now() }),
    });
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="lg"
      title={
        approving ? '평가 기준 승인' : readOnly ? '확정된 평가 기준' : '평가 기준 수정 및 확정'
      }
      description={
        approving
          ? '본부장이 확정한 기준으로 승인 기록을 남깁니다.'
          : readOnly
            ? undefined
            : '리더와 정한 평가 항목·비중·통과선을 기록합니다.'
      }
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {readOnly ? '닫기' : '취소'}
          </Button>
          {(!readOnly || approving) && (
            <Button disabled={!canConfirm} onClick={submit}>
              {approving ? '승인 기록' : '리더 검토 요청'}
            </Button>
          )}
        </>
      }
    >
      <div className="flex flex-col gap-3">
        {hasDuplicates && !readOnly && (
          <p className="type-body-sm text-error">
            같은 역할에 제목 또는 질문이 중복된 항목이 있습니다.
          </p>
        )}
        {!readOnly && !leaderItems.length && (
          <p className="type-body-sm text-on-surface-variant">
            최종 판단까지 진행하려면 리더 평가 기준이 필요합니다.
          </p>
        )}
        {!readOnly && !leaderItems.length && (
          <Button
            variant="secondary"
            onClick={() => patch({ criteria: [...leaderQuestions, ...review.criteria] })}
          >
            회사 공통 리더 항목 가져오기
          </Button>
        )}
        {review.criteria.map((c, i) => (
          <div
            key={i}
            className="flex flex-col gap-2 rounded-base border border-outline-variant p-3"
          >
            <Label htmlFor={`role-${i}`}>역할</Label>
            <Select
              id={`role-${i}`}
              disabled={readOnly || !!c.type?.startsWith('peer') || c.id?.startsWith('P')}
              value={c.role || ''}
              onChange={(e) =>
                patch({
                  criteria: review.criteria.map((x, n) =>
                    n === i ? { ...x, role: e.target.value } : x,
                  ),
                })
              }
            >
              {!c.role && <option value="">미지정</option>}
              {roles.map((r) => (
                <option key={r}>{r}</option>
              ))}
            </Select>
            <Label htmlFor={`title-${i}`}>항목</Label>
            <Input
              id={`title-${i}`}
              disabled={readOnly}
              value={c.title}
              onChange={(e) =>
                patch({
                  criteria: review.criteria.map((x, n) =>
                    n === i ? { ...x, title: e.target.value } : x,
                  ),
                })
              }
            />
            <Label htmlFor={`question-${i}`}>
              {c.role === '리더' ? '평가 질문 (1~5점 선택)' : '질문'}
            </Label>
            <Textarea
              id={`question-${i}`}
              disabled={readOnly}
              value={c.question || ''}
              placeholder={readOnly ? '자료에 질문 원문 없음' : undefined}
              onChange={(e) =>
                patch({
                  criteria: review.criteria.map((x, n) =>
                    n === i ? { ...x, question: e.target.value } : x,
                  ),
                })
              }
            />
            {c.source && <p className="type-body-sm text-on-surface-variant">출처: {c.source}</p>}
            {c.evidence && (
              <p className="type-body-sm text-on-surface-variant">근거 안내 · {c.evidence}</p>
            )}
            {c.role === '리더' && (
              <>
                <Label htmlFor={`weight-${i}`}>항목 비중 (%) · 선택</Label>
                <Input
                  id={`weight-${i}`}
                  type="number"
                  min="0"
                  max="100"
                  disabled={readOnly}
                  value={c.weight || ''}
                  onChange={(e) =>
                    patch({
                      criteria: review.criteria.map((x, n) =>
                        n === i ? { ...x, weight: e.target.value } : x,
                      ),
                    })
                  }
                />
              </>
            )}
            <Button
              variant="ghost"
              size="sm"
              disabled={readOnly}
              onClick={() => patch({ criteria: review.criteria.filter((_, n) => n !== i) })}
            >
              항목 삭제
            </Button>
          </div>
        ))}
        {!readOnly && (
          <Button
            variant="secondary"
            onClick={() =>
              patch({
                criteria: [
                  ...review.criteria,
                  { role: '리더', title: '', question: '', source: '직접 작성', weight: '' },
                ],
              })
            }
          >
            항목 직접 추가
          </Button>
        )}
        {(!readOnly || review.useCutoff) && (
          <label className="flex items-center gap-2 type-body-sm">
            <Checkbox
              disabled={readOnly}
              checked={review.useCutoff}
              onChange={(e) => patch({ useCutoff: e.target.checked })}
            />{' '}
            통과선 사용
          </label>
        )}
        {review.useCutoff && (
          <>
            <Label htmlFor="cutoff">확정된 통과선 (100점 기준)</Label>
            <Input
              id="cutoff"
              type="number"
              min="0"
              max="100"
              value={review.cutoff}
              disabled={readOnly}
              onChange={(e) => patch({ cutoff: e.target.value })}
            />
          </>
        )}
        {(!readOnly || review.cutoffNote) && (
          <>
            <Label htmlFor="cutoff-note">케이스별 판단 참고 조건</Label>
            <Input
              id="cutoff-note"
              value={review.cutoffNote || ''}
              disabled={readOnly}
              onChange={(event) => patch({ cutoffNote: event.target.value })}
            />
          </>
        )}
        {(!readOnly || review.approver || review.decisionMaker) && (
          <>
            <Label htmlFor="approver">기준 승인자</Label>
            <Input
              id="approver"
              value={review.decisionMaker || review.approver}
              disabled={readOnly || !!review.decisionMaker}
              onChange={(e) => patch({ approver: e.target.value })}
            />
          </>
        )}
        {readOnly && review.confirmedAt && (
          <ConfirmedMeta by={review.approver} at={formatDateTime(review.confirmedAt)} />
        )}
      </div>
    </Dialog>
  );
}

function suggestedDue(role, references = []) {
  if (role === '리더') {
    const meeting = references.find((item) => item.type === '피드백 면담' && item.date);
    if (!meeting) return '';
    const date = new Date(meeting.date + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() - 1);
    return date.toISOString().slice(0, 10) + 'T18:00';
  }
  if (!peerRoles.includes(role)) return '';
  const today = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const value = (part) => today.find((item) => item.type === part).value;
  const date = new Date(`${value('year')}-${value('month')}-${value('day')}T12:00:00Z`);
  for (let days = 0; days < 4;) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (![0, 6].includes(date.getUTCDay())) days++;
  }
  return date.toISOString().slice(0, 10) + 'T15:00';
}

export function EvaluatorsDialog({ review, changeEvaluator, update, onClose }) {
  const availableRoles = roles.filter((role) => review.criteria.some((item) => item.role === role));
  const defaultRole = availableRoles[0];
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="lg"
      title="평가자 및 요청 관리"
      description="평가자별 기한을 확인하세요. 동료 기한 제안은 주말을 제외하며 공휴일과 실제 일정은 담당자가 확인합니다."
    >
      <div className="flex flex-col gap-3">
        <p className="type-body-sm text-on-surface-variant">
          기업 양식 기준으로 같은 팀과 유관 팀에서 각각 1~2명을 지정합니다. 요청과 리마인드는 시연
          기록입니다.
        </p>
        {review.evaluators.map((e, i) => {
          const duplicates = review.evaluators.some(
            (other) =>
              other.id !== e.id && other.name.trim().toLowerCase() === e.name.trim().toLowerCase(),
          );
          const roleLimit = e.role === '리더' ? 1 : peerRoles.includes(e.role) ? 2 : Infinity;
          const overLimit =
            review.evaluators.filter(
              (other) => other.role === e.role && (other.requestedAt || other.id === e.id),
            ).length > roleLimit;
          const validName =
            e.role !== '리더' || !review.leaderName || e.name.trim() === review.leaderName;
          const subject = review.criteria.filter((item) => item.role === e.role);
          return (
            <div
              key={e.id}
              className="grid gap-3 rounded-base border border-outline-variant p-3 sm:grid-cols-2"
            >
              <div>
                <Label htmlFor={`ev-name-${i}`}>평가자 이름</Label>
                <Input
                  id={`ev-name-${i}`}
                  disabled={!!e.requestedAt}
                  value={e.name}
                  onChange={(event) => changeEvaluator(i, { name: event.target.value })}
                />
              </div>
              <div>
                <Label htmlFor={`ev-role-${i}`}>역할</Label>
                <Select
                  id={`ev-role-${i}`}
                  disabled={!!e.requestedAt}
                  value={e.role}
                  onChange={(event) => {
                    const role = event.target.value;
                    changeEvaluator(i, {
                      role,
                      due: suggestedDue(role, review.references),
                      ...(role === '리더' && review.leaderName ? { name: review.leaderName } : {}),
                    });
                  }}
                >
                  {[...new Set([e.role, ...availableRoles])].map((role) => (
                    <option key={role}>{role}</option>
                  ))}
                </Select>
              </div>
              <div>
                <Label htmlFor={`due-${i}`}>평가 기한</Label>
                <Input
                  id={`due-${i}`}
                  type="datetime-local"
                  value={e.due || ''}
                  disabled={!!e.submittedAt}
                  onChange={(event) => changeEvaluator(i, { due: event.target.value })}
                />
              </div>
              <div>
                <Label htmlFor={`method-${i}`}>수집 방식</Label>
                <Select
                  id={`method-${i}`}
                  value={e.format || '폼'}
                  disabled={!!e.submittedAt || !peerRoles.includes(e.role)}
                  onChange={(event) => changeEvaluator(i, { format: event.target.value })}
                >
                  <option>폼</option>
                  <option>대면 문답</option>
                </Select>
              </div>
              <div className="sm:col-span-2">
                <p className="type-body-sm text-on-surface-variant">
                  {e.submittedAt
                    ? `응답 완료 · ${formatDateTime(e.submittedAt)}`
                    : e.requestedAt
                      ? `요청 기록 · ${formatDateTime(e.requestedAt)}`
                      : '요청 전'}
                  {!!e.reminders?.length && ` · 리마인드 ${e.reminders.length}회`}
                </p>
                {e.name.trim() && duplicates && (
                  <p className="type-body-sm text-error">같은 사람이 이미 지정되어 있습니다.</p>
                )}
                {overLimit && (
                  <p className="type-body-sm text-error">이 역할의 평가자 인원을 초과했습니다.</p>
                )}
                {!validName && (
                  <p className="type-body-sm text-error">
                    케이스에 지정된 평가 리더를 입력해 주세요.
                  </p>
                )}
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="secondary"
                    disabled={
                      !review.confirmed ||
                      !e.name.trim() ||
                      !e.due ||
                      !!e.requestedAt ||
                      !subject.length ||
                      duplicates ||
                      overLimit ||
                      !validName
                    }
                    onClick={() =>
                      changeEvaluator(i, {
                        name: e.name.trim(),
                        requestedAt: now(),
                        answers: subject.map(() => ({})),
                      })
                    }
                  >
                    요청 기록
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!e.requestedAt || !!e.submittedAt}
                    onClick={() =>
                      changeEvaluator(i, { reminders: [...(e.reminders || []), now()] })
                    }
                  >
                    리마인드 기록
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={!!e.requestedAt}
                    onClick={() =>
                      update({ evaluators: review.evaluators.filter((item) => item.id !== e.id) })
                    }
                  >
                    삭제
                  </Button>
                </div>
              </div>
            </div>
          );
        })}
        <Button
          variant="secondary"
          disabled={!defaultRole}
          onClick={() =>
            update({
              evaluators: [
                ...review.evaluators,
                {
                  id: crypto.randomUUID(),
                  name:
                    defaultRole === '리더' && !review.evaluators.length
                      ? review.leaderName || ''
                      : '',
                  role: defaultRole,
                  due: suggestedDue(defaultRole, review.references),
                  answers: [],
                  reminders: [],
                },
              ],
            })
          }
        >
          평가자 추가
        </Button>
      </div>
    </Dialog>
  );
}

function RatingField({ name, answer, disabled, onChange }) {
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-2 type-label-md text-on-surface">평가 점수 (1~5)</legend>
      <div className="grid grid-cols-5 gap-1.5">
        {ratingOptions.map(([score, label]) => (
          <label key={score} className="min-w-0">
            <input
              type="radio"
              name={name}
              value={score}
              className="peer sr-only"
              aria-label={`${score}점 · ${label}`}
              checked={!answer.unrated && Number(answer.score) === score}
              onChange={() => onChange({ score, unrated: false })}
            />
            <span className="flex min-h-12 cursor-pointer items-center justify-center rounded-base border border-outline-variant bg-surface-container-lowest px-1 type-label-lg text-on-surface peer-checked:border-primary peer-checked:bg-primary-tint peer-checked:text-primary peer-focus-visible:ring-2 peer-focus-visible:ring-primary peer-disabled:cursor-default">
              {score}
            </span>
          </label>
        ))}
      </div>
      <p className="mt-2 type-body-sm text-on-surface-variant">
        {ratingOptions.map(([score, label]) => `${score} ${label}`).join(' · ')}
      </p>
      <label className="mt-2 inline-flex items-center gap-2 type-body-sm">
        <input
          type="radio"
          name={name}
          value="unrated"
          className="size-4 accent-primary"
          checked={!!answer.unrated}
          onChange={() => onChange({ score: '', unrated: true })}
        />
        {unratedLabel}
      </label>
    </fieldset>
  );
}

export function ResponseDialog({ review, evaluatorId, update, readOnly, onClose }) {
  const index = review.evaluators.findIndex((item) => item.id === evaluatorId);
  const evaluator = review.evaluators[index];
  const items = review.criteria.filter((item) => item.role === evaluator.role);
  const [answers, setAnswers] = useState(() => items.map((_, i) => evaluator.answers[i] || {}));
  const [opinion, setOpinion] = useState(evaluator.opinion || '');
  const [overallNote, setOverallNote] = useState(evaluator.overallNote || '');
  const [followup, setFollowup] = useState(evaluator.followup || '');
  const [attendanceNote, setAttendanceNote] = useState(evaluator.attendanceNote || '');
  const leader = evaluator.role === '리더';
  const pastDeadline = !evaluator.due || new Date(evaluator.due) < new Date();
  const supplementOnly = !readOnly && pastDeadline && canSupplementScore(review, evaluator);
  const locked =
    readOnly || (!!evaluator.submittedAt && (!leader || pastDeadline) && !supplementOnly);
  const valid =
    items.length &&
    items.every(
      (item, i) =>
        (supplementOnly && !evaluator.answers[i]?.unrated) ||
        item.optional ||
        (answers[i].comment?.trim() &&
          (!leader || answers[i].unrated || isRating(answers[i].score)) &&
          (item.type !== 'peerScale' || isRating(answers[i].score)) &&
          (item.type !== 'peerChoice' || answers[i].choice)),
    ) &&
    (!leader || (opinion && overallNote.trim()));
  const changeAnswer = (index, patch) =>
    setAnswers((previous) =>
      previous.map((answer, i) => (i === index ? { ...answer, ...patch } : answer)),
    );
  const submit = () => {
    const at = now();
    const next = {
      ...evaluator,
      answers,
      submittedAt: evaluator.submittedAt || at,
      ...(evaluator.submittedAt ? { amendedAt: at } : {}),
      ...(leader ? { opinion, overallNote, followup, attendanceNote } : {}),
    };
    update({
      evaluators: review.evaluators.map((e, i) => (i === index ? next : e)),
      responseHistory: [
        ...(review.responseHistory || []),
        { evaluatorId, at, answers, opinion, overallNote, followup, attendanceNote },
      ],
      analysis: '',
      analyzedAt: null,
      analysisEvidence: [],
    });
    onClose();
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      size="lg"
      title={
        supplementOnly ? '미평가 항목 근거 보완' : locked ? '평가 응답 원본' : '평가 응답 기록'
      }
      description={`${evaluator.name} · ${evaluator.role} · ${evaluator.format || '폼'}`}
      footer={
        !locked && (
          <Button disabled={!valid} onClick={submit}>
            {supplementOnly ? '보완 내용 기록' : '응답 제출 기록'}
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-3">
        {leader && !locked && (
          <p className="type-body-sm text-on-surface-variant">
            {supplementOnly
              ? '마감 후에는 판단 근거가 부족했던 항목만 보완할 수 있습니다.'
              : '항목별 점수를 선택하고 근거를 한두 줄로 적어 주세요. 종합 의견은 아래에 작성합니다.'}
          </p>
        )}
        {items.map((item, i) => {
          const itemLocked = locked || (supplementOnly && !evaluator.answers[i]?.unrated);
          const question =
            leader && (item.question || !readOnly) ? ratingQuestion(item) : item.question;
          return (
            <div
              key={item.id || i}
              className="flex flex-col gap-2 rounded-base border border-outline-variant p-3"
            >
              <h4 className="type-label-lg">
                {item.title}
                {item.optional ? ' (선택)' : ''}
              </h4>
              <p className="type-body-sm">{question || '기업 자료에 질문 원문이 없습니다.'}</p>
              {leader && item.question && question !== item.question && (
                <details className="type-body-sm text-on-surface-variant">
                  <summary className="cursor-pointer">기존 질문 보기</summary>
                  <p className="mt-1">{item.question}</p>
                </details>
              )}
              {item.restricted && (
                <p className="type-body-sm text-on-surface-variant">
                  결정권자용 · 대상자 공유 제외
                </p>
              )}
              {leader ? (
                <RatingField
                  name={`score-${evaluator.id}-${i}`}
                  disabled={itemLocked}
                  answer={answers[i]}
                  onChange={(patch) => changeAnswer(i, patch)}
                />
              ) : (
                (item.type === 'peerScale' || item.type === 'peerChoice') && (
                  <div>
                    <Label htmlFor={`score-${evaluator.id}-${i}`}>
                      {item.type === 'peerChoice'
                        ? '응답'
                        : item.type === 'peerScale'
                          ? '참고 척도 (1~5)'
                          : '점수'}
                    </Label>
                    <Select
                      id={`score-${evaluator.id}-${i}`}
                      disabled={itemLocked}
                      value={
                        (item.type === 'peerChoice' ? answers[i].choice : answers[i].score) || ''
                      }
                      onChange={(event) =>
                        changeAnswer(i, {
                          [item.type === 'peerChoice' ? 'choice' : 'score']: event.target.value,
                        })
                      }
                    >
                      <option value="">선택</option>
                      {(item.type === 'peerChoice' ? peerOptions : [1, 2, 3, 4, 5]).map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </Select>
                  </div>
                )
              )}
              <div>
                <Label htmlFor={`comment-${evaluator.id}-${i}`}>
                  {leader
                    ? answers[i].unrated
                      ? '판단하기 어려운 이유 (한두 줄)'
                      : '점수 근거 (한두 줄)'
                    : '응답 및 근거'}
                </Label>
                <Textarea
                  id={`comment-${evaluator.id}-${i}`}
                  value={answers[i].comment || ''}
                  rows={leader ? 2 : undefined}
                  placeholder={
                    leader
                      ? answers[i].unrated
                        ? '예: 검토할 결과물을 받지 못했습니다.'
                        : '예: 검토한 결과물과 기준 충족 여부'
                      : undefined
                  }
                  disabled={itemLocked}
                  onChange={(event) => changeAnswer(i, { comment: event.target.value })}
                />
                {!leader && item.evidence && (
                  <p className="mt-1 type-body-sm text-on-surface-variant">{item.evidence}</p>
                )}
              </div>
            </div>
          );
        })}
        {leader && (
          <fieldset
            disabled={locked || supplementOnly}
            className="flex flex-col gap-3 rounded-base border border-outline-variant p-3"
          >
            <legend className="px-1 type-label-lg">종합 평가</legend>
            <div>
              <Label htmlFor="leader-attendance-note">근태 참고 의견 (선택)</Label>
              <Textarea
                id="leader-attendance-note"
                value={attendanceNote}
                onChange={(event) => setAttendanceNote(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="leader-opinion">리더 종합 판단</Label>
              <Select
                id="leader-opinion"
                value={opinion}
                onChange={(event) => setOpinion(event.target.value)}
              >
                <option value="">선택</option>
                {reviewOutcomes.map((outcome) => (
                  <option key={outcome}>{outcome}</option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="leader-overall-note">종합 의견 · 강점과 개선점</Label>
              <Textarea
                id="leader-overall-note"
                value={overallNote}
                onChange={(event) => setOverallNote(event.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="leader-followup">보완 과제·연장 조건 (선택)</Label>
              <Textarea
                id="leader-followup"
                value={followup}
                onChange={(event) => setFollowup(event.target.value)}
              />
            </div>
          </fieldset>
        )}
      </div>
    </Dialog>
  );
}
