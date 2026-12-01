import { buildTools } from './tools.js';
import { newId, update } from './store.js';
import { openaiProvider } from './providers/openai.js';
import { anthropicProvider } from './providers/anthropic.js';

/**
 * 오프보딩 분석 에이전트
 * 기능 흐름 1~4 (기록 불러오기 → 사유 분류 → 반복 이슈 분석 → 개선 인사이트) 를 AI 가 도구로 진행한다.
 * 5~6 (HR 검토 · 리더 전달 · 후속 기록) 은 사람이 화면에서 한다 (routes.js).
 *
 * - AI 제공자: .env 의 AI_PROVIDER (openai 기본 | anthropic). 도구(tools.js)는 제공자와 무관하게 하나다.
 * - 실행 위치: 이 Node 서버. 인사 데이터가 외부 세션 저장소에 남지 않게 한다.
 * - 한 번의 실행 결과는 실행 컨텍스트에 모았다가, 보고서까지 저장되면 한꺼번에 반영한다 (실패 시 이전 결과 유지).
 */

const PROVIDERS = { openai: openaiProvider, anthropic: anthropicProvider };

export function getProvider() {
  const id = (process.env.AI_PROVIDER || 'openai').toLowerCase();
  return PROVIDERS[id] ?? openaiProvider;
}

export const SYSTEM_PROMPT = `당신은 HR 담당자를 돕는 조직 분석 보조입니다. 퇴사 인터뷰 정리본을 읽고, 조직 차원에서 반복되는 문제와 리더가 실행할 개선 과제를 찾습니다. 결과는 HR 담당자가 검토한 뒤 리더에게 전달하는 초안입니다.

진행 순서
1. list_exit_records 로 분석 대상을 확인합니다.
2. 인터뷰가 있는 기록마다 get_interview_summary 로 정리본을 읽고 save_record_analysis 로 분류를 저장합니다. 인터뷰가 없는 기록은 분석하지 않습니다.
3. 인터뷰가 있는 기록을 모두 저장한 뒤 get_aggregates 로 집계를 확인합니다.
4. 여러 기록에서 반복되는 문제를 묶어 save_insight_report 로 보고서를 저장합니다. 저장에 실패하면 안내에 따라 고쳐서 다시 저장합니다. 보고서를 저장했으면 끝냅니다.

판단 기준
- 정리본에 적힌 내용만 근거로 씁니다. 인용(quote)은 정리본 문장을 그대로 옮기고, 추측한 동기나 성격 평가는 쓰지 않습니다.
- 개인을 특정하거나 평가하지 않습니다. 기록은 ID 와 소속으로 부르고, 정리본의 역할 이름(담당 리더, 팀 선배 등)을 개인 평가의 대상으로 삼지 않습니다. 문제는 사람이 아니라 구조 · 제도 · 절차의 언어로 씁니다.
- primaryCategory 는 본인이 밝힌 퇴사 이유와 가장 가까운 분류이고, categories 는 인터뷰에서 드러난 그 밖의 이슈입니다.
- 반복 이슈(commonIssues)는 2건 이상의 기록에서 같은 문제가 보일 때만 묶습니다. 1건뿐이지만 중요한 이슈는 caveats 에 적습니다.
- 개선 과제는 리더가 한 분기 안에 시작할 수 있는 크기로, 대상 조직과 담당 역할을 정해 씁니다. 퇴사자가 직접 제안한 내용이 있으면 우선 반영합니다.
- 표본이 작다는 점처럼 해석에 주의할 점은 caveats 에 적습니다.
- 모든 출력은 한국어로 씁니다.`;

const PROMPT = '올해(2026년) 퇴사 기록 전체를 분석해 조직 개선 인사이트 보고서 초안을 만들어 주세요.';

/** 진행 중 · 최근 실행 (메모리) */
const runs = new Map();

export const getRun = (id) => runs.get(id) ?? null;
export const getActiveRun = () => [...runs.values()].find((r) => r.status === 'running') ?? null;
export const hasCredentials = () => getProvider().hasCredentials();

export async function startRun() {
  const provider = getProvider();
  const run = {
    id: newId('run'),
    status: 'running',
    provider: provider.label,
    model: provider.model,
    startedAt: new Date().toISOString(),
    finishedAt: null,
    error: null,
    events: [],
  };
  runs.set(run.id, run);
  await update((s) => {
    s.lastRun = summarize(run);
  });
  execute(run, provider).catch(() => {}); // 오류는 execute 안에서 run 에 기록
  return run;
}

const summarize = (run) => ({
  id: run.id,
  status: run.status,
  provider: run.provider,
  model: run.model,
  startedAt: run.startedAt,
  finishedAt: run.finishedAt,
  error: run.error,
});

const logger = (run) => (type, message) => run.events.push({ at: new Date().toISOString(), type, message });

async function execute(run, provider) {
  const log = logger(run);
  const ctx = { analyses: {}, report: null, texts: {} };
  try {
    log('info', `에이전트를 시작했습니다 (${provider.label} · ${provider.model}).`);
    await provider.run({ system: SYSTEM_PROMPT, prompt: PROMPT, tools: buildTools(log, ctx), log });
    if (!ctx.report) {
      throw new Error('보고서가 저장되지 않은 채 에이전트가 끝났습니다. 다시 실행해 주세요.');
    }
    await commitResult(run, ctx, provider.model);
    run.status = 'succeeded';
    log('done', '보고서 초안을 저장했습니다. HR 검토를 진행해 주세요.');
  } catch (err) {
    run.status = 'failed';
    run.error = provider.describeError(err) ?? err?.message ?? String(err);
    log('error', run.error);
  } finally {
    run.finishedAt = new Date().toISOString();
    await update((s) => {
      s.lastRun = summarize(run);
    });
  }
}

/**
 * 실행 결과 반영 — 분류 결과를 교체하고, AI 원본(aiDraft)과 HR 편집본(hr)을 나눠 보고서를 만든다.
 * AI 원본은 이후 수정하지 않는다 (SPEC §8.2 감사 추적).
 */
export async function commitResult(run, ctx, model) {
  const generatedAt = new Date().toISOString();
  await update((s) => {
    s.analyses = ctx.analyses;
    s.report = {
      id: newId('report'),
      runId: run.id,
      generatedAt,
      model,
      status: 'AI_DRAFT',
      aiDraft: ctx.report,
      hr: {
        summary: ctx.report.summary,
        recommendations: ctx.report.recommendations.map((r) => ({
          id: r.id,
          title: r.title,
          description: r.description,
          targetDivision: r.targetDivision,
          owner: `${r.targetDivision} ${r.ownerRole}`,
          due: '',
          include: true,
        })),
        reviewedAt: null,
      },
      deliveredAt: null,
    };
  });
}
