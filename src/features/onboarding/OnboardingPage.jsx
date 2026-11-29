import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import {
  Bot,
  ChevronRight,
  Eye,
  FileText,
  Forward,
  Loader2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useOnboardingSuggestions } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { computeHires, useOnboardingStore } from '@/stores/onboardingStore';
import { toast } from '@/stores/toastStore';
import { useUiStore } from '@/stores/uiStore';
import { Button } from '@/components/ui/Button';
import { Badge, StatusPill } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
import { Dialog } from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Field';
import { OnboardingBoundary } from './OnboardingBoundary';

export default function OnboardingPage() {
  return (
    <OnboardingBoundary>
      <Onboarding />
    </OnboardingBoundary>
  );
}

/**
 * 역할별 화면
 * - HR 담당자: 입사자 화면 미리보기 + HR 담당자 화면(하위 화면 이동 카드)
 * - 신규 입사자: 본인 온보딩 화면(도우미 챗봇 + 체크리스트)만 표시
 */
function Onboarding() {
  const hire = useOnboardingStore((s) => s.hire);
  const isHr = useUiStore((s) => s.onboardingRole) === 'hr';

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="type-headline-lg text-on-surface">
            {hire.name} 님의 온보딩 · 입사 <span className="tabular-nums">{hire.day}</span>일차
          </h2>
          <p className="type-body-sm text-on-surface-variant">
            {isHr
              ? '입사자가 보는 화면 (내용은 예시)'
              : '궁금한 점은 온보딩 도우미에게 물어보고, 1주차 체크리스트를 완료해 주세요.'}
          </p>
        </div>
        {isHr && (
          <StatusPill tone="info" icon={Eye}>
            입사자 화면 미리보기
          </StatusPill>
        )}
      </div>

      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <HelperChat />
        <div className="flex flex-col gap-6 xl:col-span-5">
          <WeeklyChecklist />
          {isHr && <HrPanel />}
        </div>
      </div>
    </div>
  );
}

/* ───────────── 온보딩 도우미 (입사자용 챗봇) ───────────── */

const MAX_SUGGESTIONS = 10;
/** 같은 질문인지 비교할 때 공백·문장부호 차이는 무시한다 */
const normalizeQuestion = (s) => s.replace(/[\s?？.!,·]/g, '');

function HelperChat() {
  const messages = useOnboardingStore((s) => s.messages);
  const ask = useOnboardingStore((s) => s.ask);
  const askStatus = useOnboardingStore((s) => s.askStatus);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const threadRef = useRef(null);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, askStatus]);

  // 제시질문: 이 대화에서 이미 물어본 것은 빼고 앞에서부터 최대 10개
  const { data: suggestionData } = useOnboardingSuggestions();
  const suggestions = useMemo(() => {
    const asked = new Set(
      messages.filter((m) => m.from === 'user').map((m) => normalizeQuestion(m.text)),
    );
    return (suggestionData?.items ?? [])
      .filter((s) => !asked.has(normalizeQuestion(s.question)))
      .slice(0, MAX_SUGGESTIONS);
  }, [suggestionData, messages]);

  const send = async (raw) => {
    const text = raw.trim();
    if (!text || thinking) return;
    setThinking(true);
    try {
      await ask(text);
    } finally {
      setThinking(false);
    }
  };

  const submit = (e) => {
    e.preventDefault();
    if (!draft.trim() || thinking) return;
    send(draft);
    setDraft('');
  };

  return (
    <section
      aria-label="온보딩 도우미 챗봇"
      className="flex flex-col overflow-hidden rounded-md border border-outline-variant bg-surface-container-lowest xl:sticky xl:top-22 xl:col-span-7"
    >
      <header className="flex items-center justify-between gap-2 border-b border-outline-variant px-6 py-4">
        <div className="flex items-center gap-2">
          <Bot size={20} strokeWidth={1.75} className="text-primary" aria-hidden />
          <h3 className="type-headline-sm text-on-surface">온보딩 도우미</h3>
        </div>
        <Badge tone="ai" icon={Sparkles}>
          AI 가이드 연동
        </Badge>
      </header>

      <div
        ref={threadRef}
        aria-live="polite"
        className="flex h-[min(640px,calc(100vh-280px))] min-h-[360px] flex-col gap-4 overflow-y-auto p-6"
      >
        {messages.length === 0 && !askStatus && (
          <p className="type-body-md text-on-surface-variant">
            근태 · 휴가 · 급여 · 복리후생 · 보안 규정에서 찾아 답해 드립니다. 규정에 없는 내용은
            답을 만들지 않고 HR 담당자에게 전달합니다.
          </p>
        )}
        {messages.map((m) => (
          <ChatMessage key={m.id} message={m} />
        ))}
        {askStatus && (
          <div
            className="flex items-center gap-2 type-body-sm text-on-surface-variant"
            role="status"
          >
            <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-ai" aria-hidden />
            {askStatus}
          </div>
        )}
      </div>

      {suggestions.length > 0 && (
        <div className="flex flex-col gap-2 border-t border-outline-variant px-6 py-4">
          <span id="suggestion-title" className="type-label-md text-on-surface-variant">
            이런 것을 물어볼 수 있어요
          </span>
          <ul aria-labelledby="suggestion-title" className="flex flex-wrap gap-2">
            {suggestions.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={thinking}
                  onClick={() => send(s.question)}
                  className="inline-flex h-8 items-center rounded-full border border-outline-variant bg-surface-container-lowest px-3 type-label-md text-on-surface-variant transition-state hover:border-primary hover:text-primary disabled:pointer-events-none disabled:opacity-40"
                >
                  {s.question}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      <form
        onSubmit={submit}
        className="flex items-center gap-2 border-t border-outline-variant bg-surface-container-low px-6 py-4"
      >
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="궁금한 것을 물어보세요"
          aria-label="온보딩 도우미에게 질문하기"
        />
        <Button type="submit" disabled={!draft.trim() || thinking}>
          보내기
        </Button>
      </form>
    </section>
  );
}

function ChatMessage({ message: m }) {
  if (m.from === 'user') {
    return (
      <div className="flex justify-end">
        <p className="max-w-md rounded-md bg-primary px-4 py-2.5 type-body-md text-on-primary">
          {m.text}
        </p>
      </div>
    );
  }

  if (m.from === 'error') {
    return (
      <div className="flex justify-start">
        <p
          role="alert"
          className="max-w-lg rounded-md bg-error-container px-4 py-3 type-body-md text-on-error-container"
        >
          도우미 서버에 연결하지 못했습니다. 잠시 뒤 다시 질문해 주세요.
        </p>
      </div>
    );
  }

  if (m.from === 'escalated') {
    const conflict = m.reason === 'conflict';
    return (
      <div className="flex justify-start">
        <div className="flex max-w-lg flex-col gap-1 rounded-md border border-warning/30 bg-warning-container/60 px-4 py-3 text-on-warning-container">
          <span className="flex items-center gap-1.5 type-label-md">
            <Forward size={16} strokeWidth={1.75} aria-hidden />
            HR 담당자 전달됨
          </span>
          <p className="type-body-md">
            {conflict ? (
              <>
                규정 문서끼리 내용이 달라 확정해 답할 수 없습니다.
                <br />
                HR 담당자에게 확인을 요청했습니다.
              </>
            ) : (
              <>
                온보딩 자료에 없어 답할 수 없습니다.
                <br />
                HR 담당자에게 질문을 전달했습니다.
              </>
            )}
          </p>
        </div>
      </div>
    );
  }

  return <AiMessage message={m} />;
}

/** AI 답변 — SPEC §8.2 시각 언어(ai 좌측 보더 + 배지 + 근거/출처 + 고지). 근거 문단 원문은 팝업으로 본다 */
function AiMessage({ message: m }) {
  const [open, setOpen] = useState(false);
  const sources = m.sources ?? [];

  return (
    <div className="flex justify-start">
      <div className="flex max-w-xl flex-col gap-1.5 rounded-md border border-l-4 border-ai/20 border-l-ai bg-ai-container/40 px-4 py-3">
        <span className="type-label-sm text-on-ai-container">
          {m.origin === 'hr'
            ? 'HR 등록 답변'
            : m.mode === 'quote'
              ? '규정 원문 안내'
              : m.streaming
                ? 'AI 답변 작성 중'
                : 'AI 답변'}
        </span>
        <p className="type-body-md whitespace-pre-line text-on-surface">
          {m.text}
          {m.streaming && (
            <span aria-hidden className="ml-0.5 inline-block h-4 w-0.5 translate-y-0.5 bg-ai" />
          )}
        </p>
        {m.notice && (
          <p className="rounded-base bg-warning-container px-3 py-2 type-body-sm whitespace-pre-line text-on-warning-container">
            {m.notice}
          </p>
        )}
        {!m.streaming && <p className="type-body-sm text-on-surface-variant">출처: {m.source}</p>}
        {sources.length > 0 && (
          <div>
            <Button variant="secondary" size="sm" leftIcon={FileText} onClick={() => setOpen(true)}>
              {m.origin === 'hr' ? '등록된 답 원문 보기' : '규정 원문 보기'}
              <span className="tabular-nums">({sources.length})</span>
            </Button>
          </div>
        )}
        {m.origin !== 'hr' && !m.streaming && (
          <p className="type-body-sm text-on-ai-container">
            {m.mode === 'quote'
              ? '규정 원문을 그대로 보여 드립니다. 해석이 필요하면 HR 담당자에게 확인해 주세요.'
              : 'AI가 규정을 바탕으로 정리한 안내입니다. 정확한 내용은 규정 원문을 확인해 주세요.'}
          </p>
        )}
      </div>

      <Dialog
        open={open}
        onOpenChange={setOpen}
        size="lg"
        title="답변의 근거 원문"
        description="도우미가 이 답을 만들 때 근거로 쓴 문단입니다. 사람이 쓴 원문 그대로이며 AI가 고치지 않았습니다."
        footer={
          <Button variant="secondary" onClick={() => setOpen(false)}>
            원문 닫기
          </Button>
        }
      >
        <ul className="flex flex-col gap-4">
          {sources.map((src) => (
            <li
              key={src.id}
              className="flex flex-col gap-2 rounded-base border border-outline-variant bg-surface-container-low p-4"
            >
              <div className="flex flex-col gap-0.5">
                <h4 className="type-headline-sm text-on-surface">{src.title}</h4>
                <p className="type-label-sm text-on-surface-variant tabular-nums">
                  {src.label}
                  {src.lastModified && ` · 최종 수정 ${formatDate(src.lastModified)}`}
                </p>
              </div>
              <p className="type-body-md whitespace-pre-line text-on-surface">{src.text}</p>
              {src.note && (
                <p className="rounded-base bg-warning-container px-3 py-2 type-body-sm whitespace-pre-line text-on-warning-container">
                  {src.note}
                </p>
              )}
            </li>
          ))}
        </ul>
      </Dialog>
    </div>
  );
}

/* ───────────── 1주차 체크리스트 ───────────── */

function WeeklyChecklist() {
  const checklist = useOnboardingStore((s) => s.checklist);
  const toggleCheck = useOnboardingStore((s) => s.toggleCheck);
  const done = checklist.filter((c) => c.done).length;
  const pct = checklist.length ? (done / checklist.length) * 100 : 0;

  return (
    <Card as="section" aria-labelledby="checklist-title" className="flex flex-col gap-4">
      <CardHeader
        as="h3"
        title={<span id="checklist-title">1주차 체크리스트</span>}
        actions={
          <span className="type-label-lg text-primary tabular-nums">
            {done} / {checklist.length} 완료
          </span>
        }
      />
      <div
        role="progressbar"
        aria-label="체크리스트 진행률"
        aria-valuemin={0}
        aria-valuemax={checklist.length}
        aria-valuenow={done}
        className="h-2.5 w-full rounded-full bg-surface-container"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-200"
          style={{ width: `${pct}%` }}
        />
      </div>
      <ul className="flex flex-col gap-2 pt-1">
        {checklist.map((c, i) => (
          <li key={c.id} className="flex items-center gap-2">
            <Checkbox
              id={c.id}
              checked={c.done}
              onChange={() =>
                toggleCheck(c.id).catch(() =>
                  toast('체크 상태를 저장하지 못했습니다. 다시 시도해 주세요.'),
                )
              }
            />
            <label htmlFor={c.id} className="cursor-pointer type-body-sm text-on-surface">
              <span className="tabular-nums">{i + 1}.</span> {c.label}
            </label>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ───────────── HR 담당자 화면 (카드 클릭 → 하위 화면 이동) ───────────── */

function HrPanel() {
  const questions = useOnboardingStore((s) => s.questions);
  const hiresRaw = useOnboardingStore((s) => s.hires);
  const checklist = useOnboardingStore((s) => s.checklist);
  const hire = useOnboardingStore((s) => s.hire);
  const total = useOnboardingStore((s) => s.checklistTotal);
  const faq = useOnboardingStore((s) => s.faq);

  const hires = useMemo(
    () => computeHires(hiresRaw, checklist, hire.id),
    [hiresRaw, checklist, hire.id],
  );
  const pending = questions.filter((q) => q.status === 'pending');
  const avg = hires.length
    ? Math.round((hires.reduce((s, h) => s + h.done, 0) / (hires.length * total)) * 100)
    : 0;
  const top3 =
    faq.items
      .slice(0, 3)
      .map((f) => `${f.rank}위 ${f.short}`)
      .join(' · ') || '아직 기록된 질문이 없습니다';

  return (
    <section
      aria-labelledby="hr-panel-title"
      className="flex flex-col gap-2 rounded-md border border-outline-variant bg-primary-tint/60 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id="hr-panel-title" className="type-headline-sm text-on-surface">
          HR 담당자 화면
        </h3>
        <Badge
          tone="primary"
          icon={ShieldCheck}
          className="border border-outline-variant bg-surface-container-lowest text-primary"
        >
          HR 전용
        </Badge>
      </div>

      <nav aria-label="HR 온보딩 관리" className="flex flex-col gap-2">
        <HrLinkCard
          to="/onboarding/questions"
          title="답하지 못한 질문과 답 등록"
          description={
            pending.length
              ? `"${pending[0].text}"${pending.length > 1 ? ` 외 ${pending.length - 1}건` : ''}`
              : '대기 중인 질문이 없습니다'
          }
          trailing={
            <span className="inline-flex h-7 items-center rounded-base bg-primary px-2.5 type-label-sm text-on-primary">
              답 등록
              {pending.length > 0 && <span className="ml-1 tabular-nums">{pending.length}</span>}
            </span>
          }
        />
        <HrLinkCard
          to="/onboarding/progress"
          title="입사자별 진행률"
          description={`진행 중 입사자 ${hires.length}명 · 평균 완료율 ${avg}%`}
          trailing={
            <span className="inline-flex items-center gap-1 type-mono-sm text-primary tabular-nums">
              {avg}%
              <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
            </span>
          }
        />
        <HrLinkCard
          to="/onboarding/faq"
          title="자주 묻는 질문 순위"
          description={top3}
          trailing={
            <span className="inline-flex items-center gap-1 type-mono-sm text-on-surface-variant">
              TOP 3
              <ChevronRight size={16} strokeWidth={1.75} aria-hidden />
            </span>
          }
        />
      </nav>
    </section>
  );
}

function HrLinkCard({ to, title, description, trailing }) {
  return (
    <Link
      to={to}
      className="flex items-center justify-between gap-2 rounded-base border border-outline-variant bg-surface-container-lowest p-3 transition-state hover:border-primary"
    >
      <span className="min-w-0">
        <span className="block type-label-md text-on-surface">{title}</span>
        <span className="block truncate type-body-sm text-on-surface-variant">{description}</span>
      </span>
      <span className="shrink-0">{trailing}</span>
    </Link>
  );
}
