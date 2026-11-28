import { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  Bot,
  CheckCircle2,
  Circle,
  Clock,
  Eye,
  Loader2,
  Send,
  Sparkles,
  UserRoundCheck,
} from 'lucide-react';
import { simulateAi, useOnboarding } from '@/lib/api';
import { formatDate } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useUiStore } from '@/stores/uiStore';
import { toast } from '@/stores/toastStore';
import { Button } from '@/components/ui/Button';
import { Badge, StatusPill } from '@/components/ui/Badge';
import { Input } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Dialog';
import { QueryBoundary } from '@/components/ui/States';
import { AI_DISCLAIMER } from '@/components/ai/AiDraftPanel';

const CHECK_STATUS = {
  done: { label: '완료', icon: CheckCircle2, className: 'text-success' },
  scheduled: { label: '예정', icon: Clock, className: 'text-info' },
  pending: { label: '대기', icon: Circle, className: 'text-outline' },
};

const QUICK_PROMPTS = ['기존 체크리스트 다시 불러오기', '사내 규정 검색', '안내 문구 추가 수정'];

export default function OnboardingPage() {
  const query = useOnboarding();
  return <QueryBoundary query={query}>{(data) => <Onboarding data={data} />}</QueryBoundary>;
}

function Onboarding({ data }) {
  const role = useUiStore((s) => s.role);
  const [messages, setMessages] = useState(data.messages);
  const [checklist, setChecklist] = useState(data.checklist);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const threadRef = useRef(null);
  const { hire } = data;

  const guideSent = checklist.find((c) => c.id === 'c3')?.status === 'done';
  const confirmRequested = checklist.find((c) => c.id === 'c4')?.status === 'done';
  const delivered = guideSent && confirmRequested;
  const steps = data.steps.map((s) => (s.id === 6 ? { ...s, done: delivered } : s));
  const canSend = role === 'hr';

  useEffect(() => {
    threadRef.current?.scrollTo({ top: threadRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, thinking]);

  const markChecklist = (id) =>
    setChecklist((list) => list.map((c) => (c.id === id ? { ...c, status: 'done' } : c)));

  const sendGuide = () => {
    markChecklist('c3');
    toast(`${hire.name}님에게 온보딩 안내 페이지를 발송했습니다.`);
  };
  const requestConfirm = () => {
    markChecklist('c4');
    toast('팀 리더와 버디(김태현님)에게 확인 요청을 보냈습니다.');
  };

  const ask = async (text) => {
    const value = text.trim();
    if (!value || thinking) return;
    setMessages((m) => [
      ...m,
      {
        id: `u-${Date.now()}`,
        from: 'user',
        author: '박서연 · HR 매니저',
        text: value,
        at: new Date().toISOString(),
      },
    ]);
    setDraft('');
    setThinking(true);
    await simulateAi(900);
    setThinking(false);
    setMessages((m) => [
      ...m,
      {
        id: `a-${Date.now()}`,
        from: 'ai',
        kind: 'text',
        stage: 'HR 요청 반영',
        text: `요청하신 "${value}" 내용을 확인했습니다. 관련 사내 규정과 기존 체크리스트를 대조해 안내 초안에 반영했어요. 변경된 항목은 안내 페이지 미리보기에서 확인할 수 있습니다.`,
        at: new Date().toISOString(),
      },
    ]);
  };

  return (
    <section
      aria-label="온보딩 AI 챗봇"
      className="flex h-[calc(100vh-112px)] min-h-[640px] flex-col overflow-hidden rounded-md border border-outline-variant bg-surface-container-lowest"
    >
      {/* 헤더 & 진행 단계 */}
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-outline-variant bg-surface-container-low px-6 py-4">
        <div className="flex items-center gap-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-base bg-ai-container text-on-ai-container">
            <Sparkles size={18} strokeWidth={1.75} aria-hidden />
          </span>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="type-headline-sm text-on-surface">온보딩 AI 어시스턴트</h2>
              <Badge tone="ai">1~6단계 대화형</Badge>
            </div>
            <p className="type-body-sm text-on-surface-variant">
              입사자 정보 입력부터 기존 자료 비교, 안내 페이지·체크리스트 생성 및 발송까지 한 번에
              진행합니다.
            </p>
          </div>
        </div>
        <ol className="flex flex-wrap items-center gap-1.5" aria-label="온보딩 진행 단계">
          {steps.map((s) => {
            const current = !s.done && steps.find((x) => !x.done)?.id === s.id;
            return (
              <li key={s.id} aria-current={current ? 'step' : undefined}>
                <StatusPill
                  tone={s.done ? 'success' : current ? 'warning' : 'neutral'}
                  icon={s.done ? CheckCircle2 : undefined}
                >
                  {s.id}. {s.label}
                  {!s.done && current && ' 대기'}
                </StatusPill>
              </li>
            );
          })}
        </ol>
      </header>

      {/* 대화 */}
      <div ref={threadRef} className="flex flex-1 flex-col gap-6 overflow-y-auto p-6" aria-live="polite">
        {messages.map((m) =>
          m.from === 'user' ? (
            <UserMessage key={m.id} message={m} />
          ) : (
            <AiMessage key={m.id} message={m}>
              {m.kind === 'comparison' && <Comparison comparison={m.comparison} followUp={m.followUp} />}
              {m.kind === 'artifacts' && (
                <>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    <div className="flex flex-col gap-1.5 rounded-base border border-outline-variant bg-surface-container-lowest p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="type-label-md text-primary">신규 입사자 안내 페이지</span>
                        <span className="type-mono-sm text-success">
                          {guideSent ? '발송됨' : '생성됨'}
                        </span>
                      </div>
                      <p className="type-body-sm text-on-surface-variant">
                        {formatDate(hire.startDate).slice(5)} 10:00 8층 피플라운지 · MacBook Pro 16 수령 ·
                        버디 김태현님(14:00) · 하이브리드/LMS 안내 포함
                      </p>
                    </div>
                    <div className="flex flex-col gap-1.5 rounded-base border border-outline-variant bg-surface-container-lowest p-3">
                      <div className="flex items-center justify-between gap-2">
                        <span className="type-label-md text-primary">
                          온보딩 체크리스트 ({checklist.length}건)
                        </span>
                        <span className="type-mono-sm text-primary tabular-nums">
                          {checklist.filter((c) => c.status === 'done').length}/{checklist.length} 완료
                        </span>
                      </div>
                      <ul className="flex flex-col gap-1">
                        {checklist.map((c) => {
                          const st = CHECK_STATUS[c.status];
                          return (
                            <li key={c.id} className="flex items-center gap-1.5 type-body-sm text-on-surface-variant">
                              <st.icon size={14} strokeWidth={1.75} className={st.className} aria-hidden />
                              <span className="flex-1">{c.label}</span>
                              <span className="type-label-sm">{st.label}</span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button size="sm" leftIcon={Send} onClick={sendGuide} disabled={!canSend || guideSent}>
                      {guideSent ? '안내 페이지 발송 완료' : `${hire.name}님에게 안내 페이지 발송`}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={UserRoundCheck}
                      onClick={requestConfirm}
                      disabled={!canSend || confirmRequested}
                    >
                      {confirmRequested ? '확인 요청 완료' : '팀 리더·버디에게 확인 요청'}
                    </Button>
                    <Button size="sm" variant="ghost" leftIcon={Eye} onClick={() => setPreviewOpen(true)}>
                      안내 페이지 미리보기
                    </Button>
                  </div>
                  {!canSend && (
                    <p className="type-body-sm text-on-surface-variant">
                      발송은 HR 담당자 모드에서 진행할 수 있습니다.
                    </p>
                  )}
                </>
              )}
            </AiMessage>
          ),
        )}
        {thinking && (
          <div className="flex items-center gap-2 type-body-sm text-on-surface-variant" role="status">
            <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-ai" aria-hidden />
            AI 응답 생성 중…
          </div>
        )}
      </div>

      {/* 입력 */}
      <footer className="flex flex-col gap-2 border-t border-outline-variant bg-surface-container-low px-6 py-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {QUICK_PROMPTS.map((p) => (
            <QuickChip key={p} onClick={() => ask(p)} disabled={thinking}>
              {p}
            </QuickChip>
          ))}
          <QuickChip
            disabled={!canSend || delivered}
            onClick={() => {
              if (!guideSent) markChecklist('c3');
              if (!confirmRequested) markChecklist('c4');
              toast('안내 페이지 발송과 확인 요청을 일괄 전달했습니다.');
            }}
          >
            안내 및 확인 요청 일괄 전달
          </QuickChip>
        </div>
        <form
          className="flex items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            ask(draft);
          }}
        >
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="수정할 안내 항목이나 사내 규정 검색 내용을 입력하세요..."
            aria-label="온보딩 챗봇 메시지 입력"
          />
          <Button type="submit" rightIcon={ArrowUp} disabled={!draft.trim() || thinking}>
            전송
          </Button>
        </form>
      </footer>

      <Dialog
        open={previewOpen}
        onOpenChange={setPreviewOpen}
        size="lg"
        title="안내 페이지 미리보기"
        description={`${hire.name}님 (${hire.team} · ${hire.position}) 전용 안내 페이지`}
        footer={
          <>
            <Button variant="secondary" onClick={() => setPreviewOpen(false)}>
              닫기
            </Button>
            <Button
              leftIcon={Send}
              disabled={!canSend || guideSent}
              onClick={() => {
                sendGuide();
                setPreviewOpen(false);
              }}
            >
              {hire.name}님에게 안내 페이지 발송
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div className="flex items-center gap-2">
            <Badge tone="ai" icon={Sparkles}>
              AI 생성 초안
            </Badge>
            <span className="type-body-sm text-on-surface-variant">HR 담당자 확인 후 발송됩니다.</span>
          </div>
          <h3 className="type-headline-md text-on-surface">{data.guidePage.title}</h3>
          <dl className="divide-y divide-outline-variant rounded-base border border-outline-variant">
            {data.guidePage.sections.map((s) => (
              <div key={s.label} className="grid grid-cols-[120px_1fr] gap-4 px-4 py-3">
                <dt className="type-label-md text-on-surface-variant">{s.label}</dt>
                <dd className="type-body-md text-on-surface">{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </Dialog>
    </section>
  );
}

function UserMessage({ message: m }) {
  return (
    <div className="flex justify-end">
      <div className="flex max-w-2xl flex-col gap-1 rounded-md bg-primary px-4 py-3 text-on-primary">
        <div className="type-label-sm opacity-80">
          {m.author}
          {m.step && ` (${m.step})`}
        </div>
        <p className="type-body-md">{m.text}</p>
      </div>
    </div>
  );
}

/** AI 메시지 — SPEC §8.2 의 시각 언어(ai 좌측 보더 + 배지 + 고지)를 대화형으로 적용 */
function AiMessage({ message: m, children }) {
  return (
    <div className="flex max-w-4xl items-start gap-2">
      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full bg-ai-container text-on-ai-container">
        <Bot size={18} strokeWidth={1.75} aria-hidden />
      </span>
      <div className="flex flex-1 flex-col gap-4 rounded-md border border-l-4 border-ai/20 border-l-ai bg-ai-container/40 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="type-label-md text-on-surface">온보딩 AI 어시스턴트</span>
          <Badge tone="ai" className="border border-ai/20 bg-surface-container-lowest">
            AI 생성 초안 · {m.stage}
          </Badge>
        </div>
        <p className="type-body-md text-on-surface">{m.text}</p>
        {children}
        <p className="type-label-sm text-on-ai-container">{AI_DISCLAIMER}</p>
      </div>
    </div>
  );
}

function Comparison({ comparison, followUp }) {
  return (
    <>
      <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
        <div className="flex flex-col gap-1 rounded-base border border-outline-variant bg-surface-container-lowest p-3">
          <span className="type-label-sm text-on-surface-variant">{comparison.before.label}</span>
          {comparison.before.items.map((i) => (
            <p key={i} className="type-body-sm text-on-surface-variant line-through">
              <span className="sr-only">변경 전: </span>• {i}
            </p>
          ))}
        </div>
        <div className="flex flex-col gap-1 rounded-base border border-info/30 bg-info-container/50 p-3">
          <span className="type-label-sm text-on-info-container">{comparison.after.label}</span>
          {comparison.after.items.map((i) => (
            <p key={i} className="type-body-sm text-on-surface">
              <span className="sr-only">변경 후: </span>• {i}
            </p>
          ))}
        </div>
      </div>
      {followUp && <p className="type-body-sm text-on-surface-variant">{followUp}</p>}
    </>
  );
}

function QuickChip({ className, ...props }) {
  return (
    <button
      type="button"
      className={cn(
        'h-7 rounded-full border border-outline-variant bg-surface-container-lowest px-2.5 type-label-sm text-on-surface-variant transition-state hover:border-primary hover:text-on-surface disabled:pointer-events-none disabled:opacity-40',
        className,
      )}
      {...props}
    />
  );
}
