import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Bot, CheckCircle2, Loader2, ShieldCheck, Sparkles, Wrench } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { toast } from '@/stores/toastStore';
import { Button } from '@/components/ui/Button';
import { Badge, StatusPill } from '@/components/ui/Badge';
import { Card } from '@/components/ui/Card';
import { OFFBOARDING_KEY, useAgentRun, useStartRun } from './api';
import { RUN_STATUS } from './labels';

const EVENT_ICON = {
  info: { icon: Bot, className: 'text-ai' },
  tool: { icon: Wrench, className: 'text-on-surface-variant' },
  done: { icon: CheckCircle2, className: 'text-success' },
  error: { icon: AlertCircle, className: 'text-error' },
};

/** 기능 흐름 1~4 — 에이전트 실행과 진행 로그 */
export function AgentRunCard({ data, canRun }) {
  const qc = useQueryClient();
  const start = useStartRun();
  const [runId, setRunId] = useState(
    data.lastRun?.status === 'running' ? data.lastRun.id : null,
  );
  const runQuery = useAgentRun(runId);
  const run = runQuery.data;
  const running = start.isPending || run?.status === 'running';
  const notified = useRef(null);

  useEffect(() => {
    if (!run || run.status === 'running' || notified.current === run.id) return;
    notified.current = run.id;
    qc.invalidateQueries({ queryKey: OFFBOARDING_KEY });
    toast(run.status === 'succeeded' ? 'AI 분석이 끝났습니다. 보고서 초안을 검토해 주세요.' : '분석에 실패했습니다.');
  }, [run, qc]);

  const onRun = () =>
    start.mutate(undefined, {
      onSuccess: (r) => setRunId(r.id),
      onError: (e) => toast(e.message),
    });

  const { totals } = data.aggregates;
  const last = run ?? data.lastRun;
  const status = last ? RUN_STATUS[last.status] : null;

  return (
    <Card as="section" aria-labelledby="agent-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-base bg-ai-container text-on-ai-container">
            <Sparkles size={20} strokeWidth={1.75} aria-hidden />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="agent-title" className="type-headline-sm text-on-surface">
                오프보딩 분석 에이전트
              </h2>
              <Badge tone="ai">
                {data.agent.provider} · {data.agent.model}
              </Badge>
              {status && <StatusPill tone={status.tone}>{status.label}</StatusPill>}
            </div>
            <p className="type-body-sm text-on-surface-variant">
              퇴사 인터뷰 정리본을 읽고 사유 분류 → 반복 이슈 분석 → 개선 과제 초안까지 만듭니다.
            </p>
            <p className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 type-body-sm text-on-surface-variant">
              <span className="tabular-nums">
                퇴사 기록 {totals.records}건 · 인터뷰 {totals.interviewed}건 · 분석 {totals.analyzed}건
              </span>
              {data.lastRun?.finishedAt && (
                <span>
                  마지막 분석 <span className="type-mono-sm">{formatDateTime(data.lastRun.finishedAt)}</span>
                </span>
              )}
            </p>
          </div>
        </div>
        <Button
          variant="ai"
          leftIcon={Sparkles}
          loading={running}
          disabled={!canRun || !data.agent.available}
          onClick={onRun}
        >
          {running ? 'AI 분석 중…' : data.report ? 'AI 분석 다시 실행' : 'AI 분석 실행'}
        </Button>
      </div>

      <p className="flex items-start gap-2 rounded-base border border-outline-variant bg-surface-container-low px-3 py-2 type-body-sm text-on-surface-variant">
        <ShieldCheck size={16} strokeWidth={1.75} className="mt-0.5 shrink-0" aria-hidden />
        AI 에는 리더 공유용 정리본만 보내고 인터뷰 원문 · HR 준비 메모는 보내지 않습니다. 사람 이름은 역할(담당
        리더, 인수자 등)로 가린 뒤 보냅니다.
      </p>

      {!data.agent.available && (
        <p role="alert" className="flex items-center gap-2 rounded-base bg-warning-container px-3 py-2 type-body-sm text-on-warning-container">
          <AlertCircle size={16} strokeWidth={1.75} aria-hidden />
          API 서버에 {data.agent.keyName} 가 없어 에이전트를 실행할 수 없습니다. 프로젝트 루트 .env 에 키를 넣고
          서버를 다시 시작해 주세요.
        </p>
      )}
      {!canRun && data.agent.available && (
        <p className="type-body-sm text-on-surface-variant">분석 실행은 HR 담당자 모드에서 할 수 있습니다.</p>
      )}
      {last?.status === 'failed' && last.error && !running && (
        <p role="alert" className="flex items-center gap-2 rounded-base bg-error-container px-3 py-2 type-body-sm text-on-error-container">
          <AlertCircle size={16} strokeWidth={1.75} aria-hidden />
          {last.error}
        </p>
      )}

      {run?.events?.length > 0 && (
        <ol
          aria-label="에이전트 진행 기록"
          aria-live="polite"
          className="flex max-h-56 flex-col gap-1.5 overflow-y-auto rounded-base border border-outline-variant bg-surface-container-lowest p-3"
        >
          {run.events.map((e, i) => {
            const meta = EVENT_ICON[e.type] ?? EVENT_ICON.info;
            return (
              <li key={i} className="flex items-start gap-2 type-body-sm text-on-surface">
                <meta.icon size={16} strokeWidth={1.75} className={cn('mt-0.5 shrink-0', meta.className)} aria-hidden />
                <span className="flex-1">{e.message}</span>
                <span className="type-mono-sm text-on-surface-variant tabular-nums">
                  {new Date(e.at).toLocaleTimeString('ko-KR', { hour12: false })}
                </span>
              </li>
            );
          })}
          {run.status === 'running' && (
            <li className="flex items-center gap-2 type-body-sm text-on-surface-variant">
              <Loader2 size={16} strokeWidth={1.75} className="animate-spin text-ai" aria-hidden />
              진행 중…
            </li>
          )}
        </ol>
      )}
    </Card>
  );
}
