// 서버 측 부품을 한 번에 조립한다. API 미들웨어(server/api.js)와 워커(scripts/worker.mjs)가 같은 조립을 쓴다.
import { createAudit } from './audit.js';
import { createCipher } from './crypto.js';
import { createCronTasks } from './jobs/cron/tasks.js';
import {
  createOneOnOneAnalyzeHandler,
  createOneOnOneSyncHandler,
} from './jobs/handlers/oneOnOne.js';
import { createProbationCriteriaHandler } from './jobs/handlers/probationCriteria.js';
import { createRecruitingAnalyzeHandler } from './jobs/handlers/recruitingAnalyze.js';
import { createQueue } from './jobs/queue.js';
import { createRunner } from './jobs/runner.js';
import { createCron } from './jobs/schedule.js';
import { createJobsDb, J } from './jobs/store.js';
import { createLlm } from './llm.js';
import { createMissionService } from './missionService.js';
import { createOnboardingService } from './onboardingService.js';
import { createOutbox } from './outbox.js';
import { createOverviewService } from './overviewService.js';
import { createOneOnOneSource } from './sources/oneOnOne.js';

const HEARTBEAT_ID = 'worker.heartbeat';
const ALIVE_WITHIN = 2 * 60_000;

/**
 * @param {object} env
 * @param {{ worker?: boolean, llm?: object, source?: object }} [opts]
 *   worker = 이 프로세스가 작업 처리기다 (scripts/worker.mjs) · llm · source 는 테스트에서 바꿔 끼운다
 */
export function createServices(env = process.env, { worker = false, ...over } = {}) {
  const jobsDb = createJobsDb(env);
  const queue = createQueue(jobsDb);
  const llm = over.llm ?? createLlm(env);
  const outbox = createOutbox(jobsDb, env);
  const audit = createAudit(jobsDb);
  const cipher = createCipher(env);
  const source = over.source ?? createOneOnOneSource(env);
  if (!cipher.ready) console.warn(`[crypto] ${cipher.reason} — 이력서 본문 저장을 거절합니다`);

  // 온보딩의 미답변 질문은 Overview 의 업무 항목과 짝을 맞춘다: 넘기면 HR 검토 대기로 등록, 답을 등록하면 완료
  const linkId = (q) => `wi-q-${q.id}`;
  const tomorrow = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const onboarding = createOnboardingService(env, {
    onEscalated: (q) =>
      overview.upsertLinked({
        id: linkId(q),
        mission: 'onboarding',
        subject: `온보딩 도우미 미답변 질문 · "${q.text}"`.slice(0, 200),
        detail: `${q.asker}${q.askerMeta ? ` (${q.askerMeta})` : ''} · ${q.reason}`,
        aiStatus: q.aiDraft ? 'AI 답변 초안' : '답변 근거 없음',
        decisionLabel: 'HR 답변 등록 필요',
        actionLabel: '답 등록',
        path: '/onboarding/questions',
        dueDate: tomorrow(),
        sourceRef: `onboarding_questions:${q.id}`,
      }),
    onAnswered: (q) => overview.completeLinked(linkId(q), 'HR 답변 등록 완료'),
    outbox,
  });
  const overview = createOverviewService(env, { onboardingSummary: () => onboarding.summary() });

  // 미션 화면에서 검토 단계가 바뀌면 Overview 의 업무 항목도 같은 단계로 맞춘다
  const missions = createMissionService(env, {
    onStage: (e) => overview.syncLinked(e),
    queue,
    outbox,
    audit,
    bodies: jobsDb,
    cipher,
  });

  const runner = createRunner({
    queue,
    handlers: {
      'probation.criteria': createProbationCriteriaHandler({ missions, llm }),
      'recruiting.analyze': createRecruitingAnalyzeHandler({ missions, llm }),
      'one-on-one.sync': createOneOnOneSyncHandler({ missions, source, queue }),
      'one-on-one.analyze': createOneOnOneAnalyzeHandler({ missions, source, llm }),
    },
  });

  const cron = createCron({
    db: jobsDb,
    tasks: createCronTasks({ missions, onboarding, overview, queue, outbox, audit }),
  });

  /** 워커가 1분마다 남기는 시각 */
  async function beat() {
    const at = new Date().toISOString();
    await jobsDb.put(J.cron, [
      {
        id: HEARTBEAT_ID,
        name: HEARTBEAT_ID,
        slot: '-',
        status: 'running',
        summary: { pid: process.pid },
        started_at: at,
        finished_at: null,
      },
    ]);
  }
  async function workerStatus() {
    const row = (await jobsDb.all(J.cron, `select=*&id=eq.${HEARTBEAT_ID}`)).find(
      (r) => r.id === HEARTBEAT_ID,
    );
    const seenAt = row?.started_at ?? null;
    const { store } = await jobsDb.info();
    return {
      // 메모리일 때는 프로세스끼리 기록을 나누지 못하므로 워커가 있어도 보이지 않는다
      alive: store === 'supabase' && !!seenAt && Date.now() - Date.parse(seenAt) < ALIVE_WITHIN,
      seenAt,
      store,
    };
  }

  // 워커가 떠 있지 않으면(또는 저장소가 메모리라 워커와 기록을 나누지 못하면) 이 프로세스가 직접 처리한다.
  // 집기가 조건부 수정이라 워커와 동시에 돌아도 한 작업이 두 번 처리되지 않는다.
  let timer = null;
  async function kick() {
    if (worker) return;
    try {
      if ((await workerStatus()).alive) return;
      await outbox.dispatch();
      await runner.tick();
      // 재시도를 기다리는 작업이 남아 있으면 잠시 뒤 다시 본다
      const waiting = (await queue.list({ status: 'queued' })).length;
      if (waiting && !timer)
        timer = setTimeout(() => {
          timer = null;
          kick();
        }, 5000);
    } catch (e) {
      console.warn(`[jobs] 작업을 처리하지 못했습니다: ${e.message}`);
    }
  }
  if (!worker) {
    queue.setOnEnqueued(() => void setImmediate(kick));
    outbox.setOnEnqueued(() => void setImmediate(kick));
  }

  return {
    onboarding,
    overview,
    missions,
    jobsDb,
    queue,
    outbox,
    audit,
    cron,
    runner,
    llm,
    beat,
    workerStatus,
    kick,
  };
}
