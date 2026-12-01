import { useEffect, useState } from 'react';
import { ClipboardList, Sparkles } from 'lucide-react';
import { useProbation } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatDate, formatDateTime } from '@/lib/format';
import { useUiStore } from '@/stores/uiStore';
import { AiDraftPanel } from '@/components/ai/AiDraftPanel';
import { ConfirmedMeta, HumanReviewPanel } from '@/components/ai/HumanReviewPanel';
import { Badge, StatusPill } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Dialog } from '@/components/ui/Dialog';
import { Select } from '@/components/ui/Field';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { Table, TableContainer, TBody, Td, Th, THead } from '@/components/ui/Table';
import { ExampleResults, SubmittedResults } from './ExampleResults';
import {
  CriteriaDialog,
  EvaluatorsDialog,
  GenerationDialog,
  ResponseDialog,
  now,
} from './ReviewDialogs';
import { ReviewDecision } from './ReviewDecision';
import { ReviewReport } from './ReviewReport';
import { CaseDialog, ProgressDialog } from './CaseDialogs';
import { companyTargets, planTimeline, referenceTypes, sourcesFor } from './companyCases';
import { analyzeResponses, calculateScore, generateQuestions } from './llm';
import { canSupplementScore, ratingQuestion } from './assessmentScale';
import { loadReviews, saveReview } from './storage';

const blank = (id) => ({
  id,
  sources: [],
  draft: [],
  criteria: [],
  confirmed: false,
  approver: '',
  useCutoff: false,
  cutoff: '',
  evaluators: [],
  analysis: '',
  decision: null,
  references: [],
  criteriaHistory: [],
});

function outcomeStatus(outcome) {
  if (outcome === '통과 (정규 전환)') return { label: '전환 확정', tone: 'success' };
  if (outcome === '미전환 (부적합)') return { label: '미전환', tone: 'error' };
  return { label: outcome, tone: 'warning' };
}

function reviewStatus(target, review) {
  if (!review) return target.status;
  if (review.decision) return outcomeStatus(review.decision.outcome);
  if (review.evaluators.some((evaluator) => canSupplementScore(review, evaluator))) {
    return { label: '근거 보완 필요', tone: 'warning' };
  }
  if (review.evaluators.some((e) => e.role === '리더' && e.submittedAt)) {
    return { label: '리더 판단', tone: 'info' };
  }
  if (review.evaluators.some((e) => e.requestedAt)) return { label: '근거 모으기', tone: 'info' };
  if (review.confirmed) return { label: '평가 진행', tone: 'info' };
  if (review.pendingApproval) return { label: '리더 검토 대기', tone: 'warning' };
  return { label: '기준 확정 대기', tone: 'warning' };
}

function evaluatorStatus(evaluator, asOf) {
  if (evaluator.archivedResponse) return { label: '회신 기록 있음', tone: 'success' };
  if (
    evaluator.submittedAt &&
    evaluator.due &&
    new Date(evaluator.submittedAt) > new Date(evaluator.due)
  ) {
    return { label: '지연 회신', tone: 'warning' };
  }
  if (evaluator.submittedAt) return { label: '응답 완료', tone: 'success' };
  if (!evaluator.requestedAt) return { label: '요청 전', tone: 'neutral' };
  if (evaluator.due && new Date(evaluator.due) < new Date(asOf || Date.now())) {
    return { label: '기한 지남', tone: 'warning' };
  }
  return { label: '응답 대기', tone: 'info' };
}

function ArchivedCriteriaPanel({ children, actions, source }) {
  return (
    <Card className="flex flex-col gap-4 border-l-4 border-ai/20 border-l-ai bg-ai-container/60 p-5">
      <CardHeader as="h3" title="확정 평가 항목 및 질문" description={source} actions={actions}>
        <Badge tone="neutral">기업 자료</Badge>
      </CardHeader>
      {children}
      <p className="type-body-sm text-on-surface-variant">
        항목과 문항은 자료팩에 확인되는 범위로 표시합니다.
      </p>
    </Card>
  );
}

export default function ProbationPage() {
  const query = useProbation();
  return <QueryBoundary query={query}>{(data) => <Probation data={data} />}</QueryBoundary>;
}

function Probation({ data }) {
  const [position, setPosition] = useState('all');
  const [selectedId, setSelectedId] = useState(companyTargets[0].id);
  const [records, setRecords] = useState(null);
  const [loadError, setLoadError] = useState(false);
  const [newCase, setNewCase] = useState(null);
  const role = useUiStore((state) => state.role);
  useEffect(() => {
    loadReviews()
      .then((items) => setRecords(Object.fromEntries(items.map((item) => [item.id, item]))))
      .catch(() => setLoadError(true));
  }, []);

  const targets = [
    ...companyTargets,
    ...data.targets,
    ...Object.values(records || {}).flatMap((review) => (review.target ? [review.target] : [])),
  ];
  const visible = targets.filter((target) => position === 'all' || target.position === position);
  const target = visible.find((item) => item.id === selectedId) || visible[0];
  const previousCase = companyTargets.find(
    (item) => item.id !== target?.id && item.position === target?.position && item.company.decision,
  );
  const pastRecord = previousCase
    ? {
        title: `${previousCase.position} · 과거 확정 기준`,
        summary: previousCase.company.criteria
          .filter((item) => item.role === '리더')
          .map((item) => item.title)
          .join(' · '),
      }
    : data.pastRecords.find((record) => record.position === target?.position);
  const [busy, setBusy] = useState(false);
  const createCase = ({ name, position: job, team, joinedAt, ...metadata }) => {
    const id = crypto.randomUUID();
    setRecords((previous) => ({
      ...previous,
      [id]: {
        ...blank(id),
        references: metadata.parentId
          ? []
          : planTimeline(joinedAt, metadata.decisionDue, metadata.endsOn),
        ...metadata,
        target: { id, name, position: job, team, joinedAt },
      },
    }));
    setPosition('all');
    setSelectedId(id);
    setNewCase(null);
  };

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
      <Card
        as="section"
        aria-labelledby="targets-title"
        className="flex flex-col gap-4 p-4 xl:col-span-4"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 id="targets-title" className="type-headline-sm text-on-surface">
            평가 대상자 ({visible.length}명)
          </h2>
          <Select
            size="sm"
            aria-label="포지션 필터"
            value={position}
            disabled={busy}
            onChange={(event) => setPosition(event.target.value)}
          >
            <option value="all">전체 포지션</option>
            {[...new Set(targets.map((item) => item.position))].map((item) => (
              <option key={item}>{item}</option>
            ))}
          </Select>
        </div>
        <ul className="flex flex-col gap-1">
          {!visible.length && (
            <li>
              <EmptyState title="해당 포지션의 평가 대상자가 없습니다" className="py-6" />
            </li>
          )}
          {visible.map((item) => {
            const active = item.id === target?.id;
            const status = reviewStatus(item, records?.[item.id] || item.company);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  aria-pressed={active}
                  disabled={busy}
                  onClick={() => setSelectedId(item.id)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-base border p-3 text-left transition-state',
                    active
                      ? 'border-primary bg-primary-tint'
                      : 'border-outline-variant bg-surface-container-low hover:border-primary',
                  )}
                >
                  <span className="min-w-0">
                    <span className="block type-label-lg text-on-surface">
                      {item.name} · {item.position}
                    </span>
                    <span className="block type-body-sm text-on-surface-variant tabular-nums">
                      입사 {formatDate(item.joinedAt)}
                      {!records?.[item.id] && ` · ${item.dday}`}
                    </span>
                  </span>
                  <StatusPill tone={status.tone}>{status.label}</StatusPill>
                </button>
              </li>
            );
          })}
        </ul>
        {records && role === 'hr' && (
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => setNewCase({})}>
            수습평가 시작
          </Button>
        )}
        {pastRecord && (
          <div className="flex flex-col gap-1 border-t border-outline-variant pt-3">
            <h3 className="type-label-md text-on-surface-variant">
              과거 유사 포지션 평가 기록 (참고)
            </h3>
            <div className="flex flex-col gap-1 rounded-base border border-outline-variant bg-surface-container-low p-3">
              <div className="type-label-md text-on-surface">{pastRecord.title}</div>
              <p className="type-body-sm text-on-surface-variant">{pastRecord.summary}</p>
            </div>
          </div>
        )}
      </Card>
      <section
        aria-label="수습평가 상세 및 최종 판단"
        className="flex flex-col gap-4 xl:col-span-8"
      >
        {!records && (
          <Card>
            {loadError
              ? '저장된 평가를 서버에서 불러오지 못했습니다.'
              : '평가 기록을 불러오는 중입니다.'}
          </Card>
        )}
        {records && target && (
          <TargetDetail
            key={target.id}
            target={target}
            pastRecord={pastRecord}
            savedReview={records[target.id] || target.company}
            savedSources={targets
              .filter(
                (item) =>
                  item.id !== target.id &&
                  item.position === target.position &&
                  records[item.id]?.decision,
              )
              .map((item) => ({
                name: `같은 직무의 확정 질문 (${item.id})`,
                kind: 'history',
                text: records[item.id].criteria
                  .filter((criterion) => criterion.role === '리더')
                  .map((criterion) =>
                    [criterion.title, criterion.question].filter(Boolean).join(' · '),
                  )
                  .join('\n'),
              }))}
            companySources={sourcesFor(
              target,
              records[target.id] || target.company,
              companyTargets,
            )}
            onPractice={() =>
              createCase({
                name: `${target.name} (질문 설계)`,
                position: target.position,
                team: target.team,
                joinedAt: target.joinedAt,
                endsOn: target.company.endsOn,
                decisionDue: target.company.decisionDue,
                leaderName: target.company.leaderName,
                decisionMaker: target.company.decisionMaker,
                references: target.company.references.filter(
                  (item) => item.type === referenceTypes[0],
                ),
                preferredCriteria: target.company.criteria
                  .filter((item) => item.role === '리더')
                  .map(({ weight, ...item }) => ({ ...item, weight: '' })),
              })
            }
            onExtend={(decision) =>
              setNewCase({
                parentId: target.id,
                name: target.name,
                position: target.position,
                team: target.team,
                joinedAt: target.joinedAt,
                endsOn: decision.date,
                leaderName: (records[target.id] || target.company)?.leaderName || '',
                decisionMaker: decision.owner,
              })
            }
            busy={busy}
            setBusy={setBusy}
            onUpdate={(patch) =>
              setRecords((previous) => ({
                ...previous,
                [target.id]: {
                  ...blank(target.id),
                  ...(previous[target.id] || target.company),
                  ...patch,
                },
              }))
            }
          />
        )}
      </section>
      {newCase && (
        <CaseDialog initial={newCase} onClose={() => setNewCase(null)} onCreate={createCase} />
      )}
    </div>
  );
}

function TargetDetail({
  target,
  pastRecord,
  savedReview,
  savedSources,
  companySources,
  onPractice,
  onExtend,
  busy,
  setBusy,
  onUpdate,
}) {
  const role = useUiStore((state) => state.role);
  const setRole = useUiStore((state) => state.setRole);
  const [dialog, setDialog] = useState(null);
  const [responseId, setResponseId] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [approvedResponses, setApprovedResponses] = useState(false);

  const isExample = !savedReview;
  const review = savedReview || blank(target.id);
  const readOnly = !!review.snapshot;
  const editableCase = !readOnly && !review.decision;
  const submitted = (evaluator) => evaluator.submittedAt || evaluator.archivedResponse;
  const active = review.evaluators.some((e) => e.requestedAt);
  const done = isExample ? target.responses.done : review.evaluators.filter(submitted).length;
  const total = isExample ? target.responses.total : review.evaluators.length;
  const peers = review.evaluators.filter((e) => ['같은 팀 동료', '유관 팀 동료'].includes(e.role));
  const leader = review.evaluators.find((e) => e.role === '리더' && e.submittedAt);
  const score = leader
    ? calculateScore(
        review.criteria.filter((c) => c.role === '리더'),
        leader.answers,
        review.useCutoff,
      )
    : null;
  const scorePending = !!(leader && review.useCutoff && score === null);
  const canSupplement = leader && canSupplementScore(review, leader);
  const history = pastRecord && {
    name: pastRecord.title,
    text: pastRecord.summary,
    kind: 'history',
  };
  const canGenerate =
    role === 'hr' &&
    !readOnly &&
    !review.confirmed &&
    !review.pendingApproval &&
    !active &&
    !(isExample && target.results);
  const draft = isExample
    ? target.criteria.items
    : review.draft.length
      ? review.draft
      : review.criteria.filter((item) => item.role === '리더');
  const confirmed = isExample ? target.criteria.confirmed : review.confirmed;
  const status = reviewStatus(target, savedReview);
  const criteriaReview = isExample ? { ...review, criteria: target.criteria.items } : review;
  const generatedAt = isExample ? target.criteria.generatedAt : review.generatedAt;
  const CriteriaPanel =
    target.company && !review.draft.length ? ArchivedCriteriaPanel : AiDraftPanel;

  const update = (patch) => {
    setMessage('저장되지 않은 변경 사항이 있습니다.');
    onUpdate(patch);
  };
  const show = (name) => {
    setError('');
    setDialog(name);
  };
  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(err.message || '요청을 처리하지 못했습니다.');
    } finally {
      setBusy(false);
    }
  };
  const save = () =>
    run(async () => {
      const saved = await saveReview(review);
      setMessage(
        saved.store === 'supabase'
          ? 'Supabase에 저장했습니다.'
          : '서버 메모리에만 저장했습니다. 서버를 다시 띄우면 사라집니다.',
      );
    });
  const generate = (sources, selectedRoles) =>
    run(async () => {
      const { items, missing } = await generateQuestions(
        sources,
        selectedRoles,
        review.preferredCriteria || [],
      );
      update({
        sources,
        questionRoles: selectedRoles,
        generatedAt: now(),
        draft: items,
        criteria: items.map((item) => ({ ...item, weight: item.weight || '' })),
        missing,
      });
      setDialog(null);
    });
  const analyze = () =>
    run(async () => {
      const responses = review.evaluators
        .filter((e) => e.submittedAt)
        .flatMap((e, respondent) =>
          review.criteria
            .filter((item) => item.role === e.role)
            .flatMap((criterion, index) => {
              const answer = e.answers[index];
              return answer && (answer.comment || answer.score || answer.choice)
                ? [
                    {
                      label: `${e.role} · ${criterion.title}`,
                      respondent: respondent + 1,
                      comment: answer.comment?.slice(0, 180),
                      score: answer.score,
                      unrated: !!answer.unrated,
                      choice: answer.choice,
                      restricted: !!criterion.restricted,
                    },
                  ]
                : [];
            }),
        );
      const supporting = (review.references || [])
        .filter(
          (item) =>
            item.note &&
            item.status === '완료' &&
            [referenceTypes[2], referenceTypes[3]].includes(item.type),
        )
        .map((item) => ({ label: item.title, comment: item.note.slice(0, 180), reference: true }));
      const evidence = [...responses, ...supporting].map((item, i) => ({
        ...item,
        id: `E${i + 1}`,
      }));
      const analysis = await analyzeResponses(evidence);
      update({ analysis, analysisEvidence: evidence, analyzedAt: now() });
      setDialog(null);
    });
  const changeEvaluator = (index, patch) =>
    update({
      evaluators: review.evaluators.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    });
  const continueExample = () => update({ snapshot: false, originalAsOf: review.asOf, asOf: null });
  const openResponse = (id) => {
    setResponseId(id);
    show('response');
  };
  const nextStep = () => {
    if (review.decision) {
      return {
        step: '결과 공유',
        hint: '결정이 기록되었습니다.',
        label: '공유 초안 보기',
        action: () => show('report'),
      };
    }
    if (readOnly) {
      return {
        step: '기업 사례 보기',
        hint: '확정된 기준과 기존 응답부터 이어서 평가할 수 있습니다.',
        label: role === 'hr' ? '평가 이어서 진행' : 'HR 담당자로 전환',
        action: role === 'hr' ? continueExample : () => setRole('hr'),
      };
    }
    if (isExample && target.results) {
      return {
        step: '기존 예시 보기',
        hint: '새 평가를 열면 질문 만들기부터 연습할 수 있습니다.',
        label: role === 'hr' ? '새 시연 평가 시작' : 'HR 담당자로 전환',
        action: role === 'hr' ? () => update({}) : () => setRole('hr'),
      };
    }
    if (review.pendingApproval) {
      return {
        step: '기준 승인',
        hint: '현업 리더가 검토하고 기준을 승인합니다.',
        label: role === 'leader' ? '평가 기준 승인' : '현업 리더로 전환',
        action: role === 'leader' ? () => show('approval') : () => setRole('leader'),
      };
    }
    if (!confirmed) {
      return {
        step: '질문 준비',
        hint: draft.length
          ? '초안을 검토하고 리더에게 승인을 요청하세요.'
          : '참고 자료와 역할을 선택해 질문 초안을 만드세요.',
        label: role !== 'hr' ? 'HR 담당자로 전환' : draft.length ? '초안 검토' : '질문 만들기',
        action:
          role !== 'hr'
            ? () => setRole('hr')
            : () => show(draft.length ? 'criteria' : 'generation'),
        ai: role === 'hr' && !draft.length,
      };
    }
    if (scorePending) {
      return {
        step: '환산 점수 보류',
        hint: '환산 점수가 필요한 평가입니다. 근거가 부족한 항목을 먼저 보완하세요.',
        label: canSupplement ? '평가 근거 보완' : '리더 응답 보기',
        action: () => openResponse(leader.id),
      };
    }
    if (!isExample && leader) {
      return {
        step: '최종 판단',
        hint: '리더 응답이 도착했습니다. 본부장이 결과와 사유를 기록합니다.',
        label: role === 'leader' ? '최종 판단 기록' : '현업 리더로 전환',
        action: role === 'leader' ? () => show('decision') : () => setRole('leader'),
      };
    }
    const response =
      review.evaluators.find(
        (item) => item.role === '리더' && item.requestedAt && !submitted(item),
      ) || review.evaluators.find((item) => item.requestedAt && !submitted(item));
    if (response) {
      return {
        step: '응답 수집',
        hint: `${response.name} · ${response.role}의 응답을 기록할 수 있습니다.`,
        label: '응답 입력',
        action: () => openResponse(response.id),
      };
    }
    return {
      step: '평가 요청',
      hint: '평가자와 기한을 지정하고 요청을 기록하세요.',
      label: role === 'hr' ? '평가자·요청 관리' : 'HR 담당자로 전환',
      action: role === 'hr' ? () => show('evaluators') : () => setRole('hr'),
    };
  };
  const next = nextStep();

  return (
    <>
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <h2 className="type-headline-md text-on-surface">
              {target.name} · {target.position} (수습 3개월 차)
            </h2>
            <StatusPill tone={total && done === total ? 'success' : 'warning'}>
              {total ? `평가 응답 ${done}/${total} 완료` : '평가자 미지정'}
            </StatusPill>
          </div>
          <p className="type-body-sm text-on-surface-variant tabular-nums">
            소속: {target.team} · 평가자:{' '}
            {isExample
              ? target.evaluators
              : review.evaluators
                  .map((e) => e.name.trim())
                  .filter(Boolean)
                  .join(', ') || '미지정'}{' '}
            · 입사일: {formatDate(target.joinedAt)}
          </p>
          {!isExample && (review.decisionDue || peers.length > 0) && (
            <p className="mt-1 type-body-sm text-on-surface-variant">
              {review.asOf && `기업 사례 · ${formatDate(review.asOf)} 기준 · `}
              {review.decisionDue && `결정 기한 ${formatDate(review.decisionDue)} · `}
              동료 회신 {peers.filter(submitted).length}/{peers.length} · 리더{' '}
              {leader ? '회신' : '미회신'}
            </p>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {!isExample && (
            <Button variant="ghost" disabled={busy} onClick={() => show('progress')}>
              수습 진행 기록
            </Button>
          )}
          {readOnly && role === 'hr' && target.company && (
            <Button variant="secondary" size="sm" disabled={busy} onClick={onPractice}>
              이 사례로 질문 만들기
            </Button>
          )}
          {!isExample && !readOnly && (
            <Button variant="secondary" disabled={busy} onClick={save}>
              Supabase에 저장
            </Button>
          )}
          <Button
            variant={next.ai ? 'ai' : 'primary'}
            leftIcon={next.ai ? Sparkles : undefined}
            disabled={busy}
            onClick={next.action}
          >
            {next.label}
          </Button>
        </div>
        <div
          aria-label="다음 단계"
          className="w-full border-t border-outline-variant pt-3 type-body-sm text-on-surface-variant"
        >
          <span className="mr-2 type-label-md text-on-surface">{next.step}</span>
          {next.hint}
        </div>
      </Card>

      {message && (
        <p role="status" className="type-body-sm text-on-surface-variant">
          {message}
        </p>
      )}
      {error && !dialog && (
        <p role="alert" className="type-body-sm text-error">
          {error}
        </p>
      )}

      <CriteriaPanel
        title="AI 평가 항목 및 질문 초안"
        kind="draft"
        headingAs="h3"
        source={
          isExample
            ? `${target.position} 과거 평가 기록 기반`
            : review.sources.length
              ? review.sources.map((item) => item.name).join(' · ')
              : target.company
                ? '기업 자료팩 · 기확정 평가 항목'
                : undefined
        }
        generatedAt={generatedAt && formatDateTime(generatedAt)}
        actions={
          confirmed ? (
            <>
              <StatusPill tone="success">기준 승인 완료</StatusPill>
              <Button variant="ghost" size="sm" disabled={busy} onClick={() => show('criteria')}>
                확정본 보기
              </Button>
            </>
          ) : review.pendingApproval ? (
            <>
              <StatusPill tone="warning">리더 검토 대기</StatusPill>
              {role === 'hr' && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => update({ pendingApproval: false })}
                >
                  검토 요청 회수
                </Button>
              )}
            </>
          ) : (
            <>
              {canGenerate && draft.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={busy}
                  onClick={() => show('generation')}
                >
                  질문 다시 만들기
                </Button>
              )}
              {!draft.length && canGenerate && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy}
                  onClick={() => show('criteria')}
                >
                  기준 직접 작성
                </Button>
              )}
            </>
          )
        }
      >
        {!!review.missing?.length && (
          <ul className="list-disc pl-5 type-body-sm text-on-surface-variant">
            {review.missing.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        )}
        {draft.length > 0 ? (
          <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {draft.slice(0, 6).map((item, index) => (
              <div
                key={index}
                className="rounded-base border border-outline-variant bg-surface-container-lowest p-3"
              >
                <div className="mb-1 flex flex-wrap items-center gap-2 type-label-md text-primary">
                  {index + 1}. {item.title}
                  {item.role && <Badge tone="neutral">{item.role}</Badge>}
                </div>
                {item.role === '리더' ? (
                  <p className="mb-1 type-label-md text-on-surface-variant">
                    1~5점 선택 · 근거 한 줄
                  </p>
                ) : item.type === 'peerChoice' || item.type === 'peerScale' ? (
                  <p className="mb-1 type-label-md text-on-surface-variant">
                    {item.type === 'peerScale'
                      ? '1~5점 참고 척도 · 짧은 이유'
                      : '선택형 · 짧은 이유'}
                  </p>
                ) : (
                  item.type === 'text' && (
                    <p className="mb-1 type-label-md text-on-surface-variant">짧은 서술</p>
                  )
                )}
                <p className="type-body-sm text-on-surface">
                  {item.role === '리더' && item.question && CriteriaPanel !== ArchivedCriteriaPanel
                    ? ratingQuestion(item)
                    : item.question || '자료에 질문 원문 없음'}
                </p>
                {item.source && (
                  <p className="mt-1 type-body-sm text-on-surface-variant">출처: {item.source}</p>
                )}
              </div>
            ))}
          </div>
        ) : (
          <p className="type-body-sm text-on-surface-variant">
            상단 버튼에서 참고 자료와 평가자 역할을 선택해 질문을 생성하세요.
          </p>
        )}
        {draft.length > 6 && (
          <p className="type-body-sm text-on-surface-variant">
            전체 {draft.length}문항은 기준 검토에서 확인할 수 있습니다.
          </p>
        )}
      </CriteriaPanel>

      {isExample && target.results && <ExampleResults target={target} />}
      {!isExample && (Array.isArray(review.analysis) ? !!review.analyzedAt : !!review.analysis) && (
        <AiDraftPanel
          title="평가 결과 AI 종합 요약"
          kind="analysis"
          headingAs="h3"
          source={`제출된 응답 ${done}건`}
          generatedAt={review.analyzedAt && formatDateTime(review.analyzedAt)}
          aside={
            score !== null && (
              <span className="type-mono-sm text-primary tabular-nums">
                리더 환산 {score.toFixed(2)} / 100
              </span>
            )
          }
        >
          {Array.isArray(review.analysis) ? (
            review.analysis.length ? (
              <ul className="flex flex-col gap-3">
                {review.analysis.map((item, i) => (
                  <li key={i}>
                    <p className="type-label-lg">{item.section}</p>
                    <p className="type-body-sm">{item.text}</p>
                    <p className="type-body-sm text-on-surface-variant">
                      근거 ·{' '}
                      {item.evidence
                        .map((id) => review.analysisEvidence?.find((e) => e.id === id)?.label || id)
                        .join(' · ')}
                    </p>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="type-body-sm">근거를 확인할 수 있는 분석 항목이 없습니다.</p>
            )
          ) : (
            <p className="type-body-md whitespace-pre-wrap text-on-surface">{review.analysis}</p>
          )}
        </AiDraftPanel>
      )}
      {!isExample && (
        <Card padded={false} className="overflow-hidden">
          <CardHeader
            as="h3"
            className="border-b border-outline-variant px-6 py-4"
            title="평가 결과 취합"
            description={
              scorePending
                ? '환산 점수 보류 · 리더 항목별 점수와 근거를 보완해야 합니다.'
                : score === null
                  ? leader && !review.useCutoff
                    ? '통과선 미사용 · 리더 항목별 점수와 근거를 표시합니다.'
                    : '리더 점수와 평가자 의견을 모읍니다.'
                  : `리더 환산 ${score.toFixed(2)} / 100 · 통과선 ${review.cutoff}점`
            }
            actions={
              <>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={busy || role !== 'hr' || !review.confirmed || !editableCase}
                  onClick={() => show('evaluators')}
                >
                  평가자 · 요청 관리
                </Button>
                {review.evaluators.some((e) => e.submittedAt) && (
                  <Button
                    variant="ai"
                    size="sm"
                    leftIcon={Sparkles}
                    disabled={busy}
                    onClick={() => {
                      setApprovedResponses(false);
                      show('analysis');
                    }}
                  >
                    AI 응답 분석
                  </Button>
                )}
                {done > 0 && (
                  <Button variant="ghost" size="sm" disabled={busy} onClick={() => show('report')}>
                    결과 공유 초안
                  </Button>
                )}
              </>
            }
          />
          {review.evaluators.length ? (
            <TableContainer>
              <Table>
                <THead>
                  <tr>
                    <Th className="pl-6">평가자</Th>
                    <Th>기한</Th>
                    <Th>응답 상태</Th>
                    <Th className="pr-6">응답 기록</Th>
                  </tr>
                </THead>
                <TBody>
                  {review.evaluators.map((evaluator) => {
                    const stage = evaluatorStatus(evaluator, review.asOf);
                    const supplement = editableCase && canSupplementScore(review, evaluator);
                    return (
                      <tr key={evaluator.id}>
                        <Td className="pl-6">
                          {evaluator.name || '미지정'} · {evaluator.role}
                        </Td>
                        <Td>{formatDateTime(evaluator.due)}</Td>
                        <Td>
                          <StatusPill tone={stage.tone}>{stage.label}</StatusPill>
                          {!!evaluator.reminders?.length && (
                            <p className="mt-1 type-body-sm text-on-surface-variant">
                              리마인드 {formatDateTime(evaluator.reminders.at(-1))}
                            </p>
                          )}
                        </Td>
                        <Td className="pr-6">
                          {(evaluator.submittedAt || (evaluator.requestedAt && editableCase)) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => openResponse(evaluator.id)}
                            >
                              {supplement
                                ? '근거 보완'
                                : evaluator.submittedAt
                                  ? '원본 보기'
                                  : '응답 입력'}
                            </Button>
                          )}
                        </Td>
                      </tr>
                    );
                  })}
                </TBody>
              </Table>
            </TableContainer>
          ) : (
            <EmptyState
              icon={ClipboardList}
              title={review.confirmed ? '평가자 지정 전입니다' : '평가 응답 수집 전입니다'}
              description={
                review.confirmed
                  ? '평가자를 지정하고 요청을 기록하세요.'
                  : '평가 기준을 확정하면 평가 요청을 관리할 수 있습니다.'
              }
            />
          )}
          {review.cutoffNote && (
            <p className="px-6 py-3 type-body-sm text-on-surface-variant">{review.cutoffNote}</p>
          )}
          {done > 0 && <SubmittedResults review={review} />}
        </Card>
      )}
      {isExample && !target.results && (
        <Card>
          <EmptyState
            icon={ClipboardList}
            title="평가 응답 수집 전입니다"
            description="평가 기준을 확정하면 평가자별 요청과 응답을 기록할 수 있습니다."
          />
        </Card>
      )}

      {isExample ? (
        <HumanReviewPanel
          title="현업 리더 최종 판단"
          role="leader"
          owner={`${target.leaderName} · HR 공동 열람`}
          status={
            <StatusPill tone={status.tone}>
              {target.decision.status === 'approved' ? '전환 승인 완료' : '리더 판단 대기'}
            </StatusPill>
          }
        >
          <p className="type-body-sm text-on-surface-variant">
            {target.decision.note || '평가 결과가 취합되면 판단 근거를 기록할 수 있습니다.'}
          </p>
          {target.decision.decidedAt && (
            <ConfirmedMeta
              by={target.decision.decidedBy}
              at={formatDateTime(target.decision.decidedAt)}
            />
          )}
        </HumanReviewPanel>
      ) : (
        <ReviewDecision
          review={review}
          role={role}
          ready={review.confirmed && !!leader && !scorePending}
          scorePending={scorePending}
          disabled={busy || !editableCase}
          update={update}
          onExtend={onExtend}
          open={dialog === 'decision'}
          onOpenChange={(open) => show(open ? 'decision' : null)}
        />
      )}

      {dialog === 'generation' && (
        <GenerationDialog
          review={review}
          history={history}
          savedSources={[...companySources, ...savedSources]}
          busy={busy}
          error={error}
          onClose={() => show(null)}
          onGenerate={generate}
        />
      )}
      {(dialog === 'criteria' || dialog === 'approval') && (
        <CriteriaDialog
          review={criteriaReview}
          readOnly={confirmed}
          approving={dialog === 'approval'}
          onClose={() => show(null)}
          onConfirm={(patch) => {
            const history = review.criteriaHistory || [];
            update(
              patch.confirmed
                ? {
                    ...patch,
                    pendingApproval: false,
                    criteriaHistory: [
                      ...history,
                      {
                        version: history.length + 1,
                        approver: patch.approver,
                        at: patch.confirmedAt,
                        items: patch.criteria,
                        useCutoff: patch.useCutoff,
                        cutoff: patch.cutoff,
                      },
                    ],
                  }
                : patch,
            );
            show(null);
          }}
        />
      )}
      {dialog === 'evaluators' && (
        <EvaluatorsDialog
          review={review}
          update={update}
          changeEvaluator={changeEvaluator}
          onClose={() => show(null)}
        />
      )}
      {dialog === 'response' && (
        <ResponseDialog
          review={review}
          evaluatorId={responseId}
          update={update}
          readOnly={!editableCase}
          onClose={() => show(null)}
        />
      )}
      {dialog === 'progress' && (
        <ProgressDialog
          target={target}
          review={review}
          readOnly={readOnly || role !== 'hr'}
          onClose={() => show(null)}
          onSave={(references) => update({ references })}
        />
      )}
      {dialog === 'report' && (
        <ReviewReport target={target} review={review} score={score} onClose={() => show(null)} />
      )}
      {dialog === 'analysis' && (
        <Dialog
          open
          onOpenChange={(open) => {
            if (!open && !busy) show(null);
          }}
          title="AI 응답 분석"
          description="제출된 응답을 이 PC에서 분석합니다."
          footer={
            <Button variant="ai" loading={busy} disabled={!approvedResponses} onClick={analyze}>
              분석 실행
            </Button>
          }
        >
          <label className="flex items-center gap-2 type-body-sm">
            <Checkbox
              checked={approvedResponses}
              disabled={busy}
              onChange={(event) => setApprovedResponses(event.target.checked)}
            />
            가명·가공 시연 자료이며 식별정보를 제거했음을 확인했습니다.
          </label>
          {error && (
            <p role="alert" className="mt-3 type-body-sm text-error">
              {error}
            </p>
          )}
        </Dialog>
      )}
    </>
  );
}
