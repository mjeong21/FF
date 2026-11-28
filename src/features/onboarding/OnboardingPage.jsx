import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { Bot, ChevronRight, Eye, Forward, Loader2, ShieldCheck, Sparkles } from 'lucide-react';
import { simulateAi } from '@/lib/api';
import { computeHires, useOnboardingStore } from '@/stores/onboardingStore';
import { useUiStore } from '@/stores/uiStore';
import { Button } from '@/components/ui/Button';
import { Badge, StatusPill } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { Checkbox } from '@/components/ui/Checkbox';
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

function HelperChat() {
  const messages = useOnboardingStore((s) => s.messages);
  const ask = useOnboardingStore((s) => s.ask);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const threadRef = useRef(null);

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking]);

  const submit = async (e) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || thinking) return;
    setDraft('');
    setThinking(true);
    await simulateAi(700);
    ask(text);
    setThinking(false);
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
        {messages.map((m) => (
          <ChatMessage key={m.id} message={m} />
        ))}
        {thinking && (
          <div className="flex items-center gap-2 type-body-sm text-on-surface-variant" role="status">
            <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-ai" aria-hidden />
            온보딩 가이드에서 찾는 중…
          </div>
        )}
      </div>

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
        <p className="max-w-md rounded-md bg-primary px-4 py-2.5 type-body-md text-on-primary">{m.text}</p>
      </div>
    );
  }

  if (m.from === 'escalated') {
    return (
      <div className="flex justify-start">
        <div className="flex max-w-lg flex-col gap-1 rounded-md border border-warning/30 bg-warning-container/60 px-4 py-3 text-on-warning-container">
          <span className="flex items-center gap-1.5 type-label-md">
            <Forward size={16} strokeWidth={1.75} aria-hidden />
            HR 담당자 전달됨
          </span>
          <p className="type-body-md">
            온보딩 자료에 없어 답할 수 없습니다.
            <br />
            HR 담당자에게 질문을 전달했습니다.
          </p>
        </div>
      </div>
    );
  }

  // AI 답변 — SPEC §8.2 시각 언어(ai 좌측 보더 + 배지 + 근거/출처)
  return (
    <div className="flex justify-start">
      <div className="flex max-w-lg flex-col gap-1 rounded-md border border-l-4 border-ai/20 border-l-ai bg-ai-container/40 px-4 py-3">
        <span className="type-label-sm text-on-ai-container">AI 답변</span>
        <p className="type-body-md text-on-surface">{m.text}</p>
        <p className="type-body-sm text-on-surface-variant">출처: {m.source}</p>
      </div>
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
            <Checkbox id={c.id} checked={c.done} onChange={() => toggleCheck(c.id)} />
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

  const hires = useMemo(() => computeHires(hiresRaw, checklist, hire.id), [hiresRaw, checklist, hire.id]);
  const pending = questions.filter((q) => q.status === 'pending');
  const avg = hires.length
    ? Math.round((hires.reduce((s, h) => s + h.done, 0) / (hires.length * total)) * 100)
    : 0;
  const top3 = faq.items
    .slice(0, 3)
    .map((f) => `${f.rank}위 ${f.short}`)
    .join(' · ');

  return (
    <section
      aria-labelledby="hr-panel-title"
      className="flex flex-col gap-2 rounded-md border border-outline-variant bg-primary-tint/60 p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id="hr-panel-title" className="type-headline-sm text-on-surface">
          HR 담당자 화면
        </h3>
        <Badge tone="primary" icon={ShieldCheck} className="border border-outline-variant bg-surface-container-lowest text-primary">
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
              답 등록{pending.length > 0 && <span className="ml-1 tabular-nums">{pending.length}</span>}
            </span>
          }
        />
        <HrLinkCard
          to="/onboarding/progress"
          title="입사자별 진행률"
          description={`12월 입사자 ${hires.length}명 · 평균 완료율 ${avg}%`}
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
