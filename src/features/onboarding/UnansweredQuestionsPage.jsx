import { useState } from 'react';
import { Link } from 'react-router';
import { CheckCircle2, Inbox } from 'lucide-react';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/cn';
import { toast } from '@/stores/toastStore';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { Button } from '@/components/ui/Button';
import { StatusPill } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { HelperText, Input, Label, Select, Textarea } from '@/components/ui/Field';
import { EmptyState } from '@/components/ui/States';
import { AiDraftPanel } from '@/components/ai/AiDraftPanel';
import { ConfirmedMeta, HumanReviewPanel } from '@/components/ai/HumanReviewPanel';
import { OnboardingBoundary } from './OnboardingBoundary';

const SCOPES = {
  all: '전체 신규 입사자 온보딩 도우미에 반영',
  single: '해당 입사자에게만 개별 답변',
};

export default function UnansweredQuestionsPage() {
  return (
    <OnboardingBoundary hrOnly>
      <UnansweredQuestions />
    </OnboardingBoundary>
  );
}

function UnansweredQuestions() {
  const questions = useOnboardingStore((s) => s.questions);
  const pending = questions.filter((q) => q.status === 'pending');
  const [selectedId, setSelectedId] = useState(pending[0]?.id ?? questions[0]?.id);
  const selected = questions.find((q) => q.id === selectedId);

  const selectNextPending = (answeredId) => {
    const next = questions.find((q) => q.status === 'pending' && q.id !== answeredId);
    if (next) setSelectedId(next.id);
  };

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
      <Card
        as="section"
        padded={false}
        aria-labelledby="q-list-title"
        className="overflow-hidden xl:col-span-5"
      >
        <CardHeader
          className="border-b border-outline-variant p-4"
          title={<span id="q-list-title">HR 전달된 미답변 질문</span>}
          actions={
            <StatusPill tone={pending.length ? 'warning' : 'success'}>
              대기 <span className="tabular-nums">{pending.length}</span>건
            </StatusPill>
          }
        />
        <ul className="divide-y divide-outline-variant">
          {questions.map((q) => {
            const active = q.id === selectedId;
            const answered = q.status === 'answered';
            return (
              <li key={q.id}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedId(q.id)}
                  className={cn(
                    'flex w-full flex-col gap-1 p-4 text-left transition-state',
                    active ? 'bg-primary-tint/60' : 'hover:bg-surface-container-low',
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span className="type-label-lg text-on-surface">{q.text}</span>
                    <StatusPill tone={answered ? 'success' : 'warning'}>
                      {answered ? '등록 완료' : '대기'}
                    </StatusPill>
                  </span>
                  <span className="type-body-sm text-on-surface-variant tabular-nums">
                    {answered
                      ? `${q.scope === 'all' ? '가이드 반영됨' : '개별 답변됨'} · ${formatDate(q.answeredAt)}`
                      : `질문자: ${q.asker} (${q.askerMeta.split(' · ')[1]}) · ${formatDate(q.askedAt)}`}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      <section aria-label="답변 작성 및 가이드 반영" className="flex flex-col gap-4 xl:col-span-7">
        {selected ? (
          <QuestionDetail
            key={selected.id}
            question={selected}
            onRegistered={() => selectNextPending(selected.id)}
          />
        ) : (
          <Card>
            <EmptyState
              icon={Inbox}
              title="전달된 질문이 없습니다"
              description="온보딩 도우미가 규정에서 답을 찾지 못한 질문이 여기에 쌓입니다."
            />
          </Card>
        )}
      </section>
    </div>
  );
}

function QuestionDetail({ question: q, onRegistered }) {
  const registerAnswer = useOnboardingStore((s) => s.registerAnswer);
  const answered = q.status === 'answered';
  const [answer, setAnswer] = useState(q.answer ?? '');
  const [source, setSource] = useState(q.source ?? q.suggestedSource ?? '');
  const [scope, setScope] = useState(q.scope ?? 'all');
  const [touched, setTouched] = useState(false);

  const answerError = touched && answer.trim().length < 10 ? '답변을 10자 이상 입력하세요.' : null;

  const [saving, setSaving] = useState(false);

  const submit = async () => {
    setTouched(true);
    if (answer.trim().length < 10 || saving) return;
    setSaving(true);
    try {
      const res = await registerAnswer(q.id, {
        answer: answer.trim(),
        source: source.trim(),
        scope,
      });
      toast(
        scope === 'all'
          ? res.indexed?.indexed === false
            ? '답변을 등록했습니다. 임베딩 서버가 꺼져 있어 도우미에는 키워드 검색으로만 반영됩니다.'
            : '답변을 등록하고 온보딩 도우미 지식베이스에 반영했습니다.'
          : `${q.asker}님 개별 답변으로 등록했습니다.`,
      );
      onRegistered();
    } catch (e) {
      toast(`답변을 등록하지 못했습니다: ${e.message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="type-headline-md text-on-surface">{q.text}</h2>
          <p className="type-body-sm text-on-surface-variant tabular-nums">
            질문자: {q.asker} ({q.askerMeta}) · 챗봇 미응답 사유: {q.reason}
          </p>
        </div>
        <StatusPill tone={answered ? 'success' : 'warning'}>
          {answered ? '답변 등록 완료' : '답변 대기'}
        </StatusPill>
      </Card>

      {q.aiDraft ? (
        <AiDraftPanel
          title="AI 추천 답변 초안"
          kind="draft"
          headingAs="h3"
          source={q.aiDraft.basis}
          actions={
            !answered && (
              <Button variant="ghost" size="sm" onClick={() => setAnswer(q.aiDraft.text)}>
                아래 입력창에 적용
              </Button>
            )
          }
        >
          <p className="rounded-base border border-outline-variant bg-surface-container-lowest p-3 type-body-sm whitespace-pre-line text-on-surface">
            {q.aiDraft.text}
          </p>
        </AiDraftPanel>
      ) : (
        <AiDraftPanel title="AI 추천 답변 초안" kind="draft" headingAs="h3" footnote={false}>
          <p className="type-body-sm text-on-surface-variant">
            관련 사내 규정에서 근거를 찾지 못했습니다. HR 담당자가 직접 답변을 작성해 주세요.
          </p>
        </AiDraftPanel>
      )}

      <HumanReviewPanel
        title="HR 공식 답변"
        role="hr"
        owner="박서연 HR 매니저"
        status={
          answered ? (
            <StatusPill tone="success" icon={CheckCircle2}>
              등록 완료
            </StatusPill>
          ) : null
        }
        footer={
          !answered && (
            <>
              <Link
                to="/onboarding"
                className="inline-flex h-10 items-center rounded-base border border-outline-variant bg-surface-container-lowest px-4 type-label-lg text-on-surface transition-state hover:bg-surface-container-low"
              >
                취소
              </Link>
              <Button onClick={submit} loading={saving}>
                답변 등록 및 가이드 반영
              </Button>
            </>
          )
        }
      >
        <div>
          <Label htmlFor="hr-answer" required={!answered}>
            HR 공식 답변 (전체 반영으로 등록하면 온보딩 도우미가 다음 질문부터 이 답을 씁니다)
          </Label>
          <Textarea
            id="hr-answer"
            rows={4}
            value={answer}
            disabled={answered}
            placeholder="입사자에게 전달할 공식 답변을 입력하세요."
            aria-invalid={!!answerError}
            aria-describedby={answerError ? 'hr-answer-err' : undefined}
            onChange={(e) => setAnswer(e.target.value)}
            onBlur={() => setTouched(true)}
          />
          {answerError && (
            <HelperText error id="hr-answer-err">
              {answerError}
            </HelperText>
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <Label htmlFor="source-doc">출처 문서 및 챕터</Label>
            <Input
              id="source-doc"
              value={source}
              disabled={answered}
              placeholder="예: 온보딩 가이드 2장 《근태·휴가》"
              onChange={(e) => setSource(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="apply-scope">반영 범위</Label>
            <Select
              id="apply-scope"
              value={scope}
              disabled={answered}
              onChange={(e) => setScope(e.target.value)}
            >
              <option value="all">{SCOPES.all}</option>
              <option value="single">해당 입사자({q.asker}님)에게만 개별 답변</option>
            </Select>
          </div>
        </div>
        {answered && <ConfirmedMeta by="박서연 HR 매니저" at={formatDate(q.answeredAt)} />}
      </HumanReviewPanel>
    </>
  );
}
