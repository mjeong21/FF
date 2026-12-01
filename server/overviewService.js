// Overview(통합 HR AI 운영 현황)와 업무 항목(hr_work_items) API 의 업무 로직. 설계: docs/api-design.md
// 업무 항목 = AI 가 초안 · 분석을 만든 뒤 사람이 검토 · 판단해야 하는 일 한 건.
//   단계(stage): hr_review(HR 검토 대기) → leader_decision(현업 리더 판단 대기) → done(완료)
// 화면의 지표는 저장해 둔 숫자가 아니라 이 테이블을 그때그때 센 값이다.
import { randomUUID } from 'node:crypto';
import { localDate } from './data/onboardingSeed.js';
import { buildOverviewSeed, MISSION_PATH } from './data/overviewSeed.js';
import { createStore } from './db.js';

export const WORK_TABLE = 'hr_work_items';
const AI_WINDOW_DAYS = 30;
const WEEK_DAYS = 7;

export const STAGES = {
  hr_review: { label: 'HR 검토 대기', tone: 'warning' },
  leader_decision: { label: '현업 리더 판단 대기', tone: 'info' },
  done: { label: '완료', tone: 'success' },
};
// 단계 전환 규칙: 지금 단계 → 갈 수 있는 단계
const TRANSITIONS = {
  hr_review: ['leader_decision', 'done'], // HR 검토 완료 → 리더에게 넘김 / HR 선에서 종결
  leader_decision: ['done', 'hr_review'], // 리더 판단 완료 / HR 에 수정 요청
  done: ['hr_review'], // 다시 열기
};

const MISSIONS = [
  {
    id: 'recruiting',
    code: 'MISSION 01',
    short: '채용',
    title: '채용 (Recruiting)',
    description:
      'JD와 지원자 이력서를 비교해 필수 요건 충족 여부, 평가 근거, 맞춤형 면접 질문을 AI로 도출합니다.',
  },
  {
    id: 'onboarding',
    code: 'MISSION 02',
    short: '온보딩',
    title: '온보딩 (Onboarding)',
    description:
      '온보딩 도우미가 사내 규정 기반으로 입사자 질문에 답하고, 답하지 못한 질문은 HR에 전달해 지식베이스를 보강합니다.',
  },
  {
    id: 'probation',
    code: 'MISSION 03',
    short: '수습평가',
    title: '수습평가 (Probation Review)',
    description:
      '과거 평가 기록 기반으로 포지션별 평가 질문 초안을 생성하고 수습 결과 요약과 최종 전환 판단을 지원합니다.',
  },
  {
    id: 'one-on-one',
    code: 'MISSION 04',
    short: '원온원',
    title: '원온원 (1:1 Meeting)',
    description:
      '면담 기록을 분석해 팀별 반복 이슈와 조직문화 인사이트, 차기 면담 질문을 추천합니다.',
  },
  {
    id: 'offboarding',
    code: 'MISSION 05',
    short: '오프보딩',
    title: '오프보딩 (Offboarding)',
    description:
      '퇴사 인터뷰 기록을 분류해 핵심 이탈 원인을 파악하고 리더에게 전달할 조직 개선 과제를 도출합니다.',
  },
];
const MISSION_IDS = MISSIONS.map((m) => m.id);
const SHORT = Object.fromEntries(MISSIONS.map((m) => [m.id, m.short]));

// 지표와 목록이 같은 범위를 쓰도록 여기서만 계산한다
/** 최근 30일 안에 AI 가 초안 · 분석을 만든 건 */
function aiRecentOf(all, now) {
  const since = now.getTime() - AI_WINDOW_DAYS * 86_400_000;
  return all.filter((r) => r.ai_generated_at && new Date(r.ai_generated_at).getTime() >= since);
}
/**
 * 주간 완료율의 대상: 최근 7일(오늘 포함)에 기한이 온 건 가운데 완료한 건 + 기한이 지난 대기 건.
 * (오늘이 기한인 대기 건은 아직 늦지 않았으므로 뺀다)
 */
function weeklyOf(all, now) {
  const today = localDate(now);
  const start = new Date(now);
  start.setDate(start.getDate() - (WEEK_DAYS - 1));
  const from = localDate(start);
  const inWeek = all.filter((r) => r.due_date >= from && r.due_date <= today);
  const finished = inWeek.filter((r) => r.stage === 'done');
  const isOnTime = (r) =>
    Boolean(r.completed_at) && localDate(new Date(r.completed_at)) <= r.due_date;
  const onTime = finished.filter(isOnTime);
  const late = inWeek.filter((r) => r.stage !== 'done' && r.due_date < today);
  return { targets: [...finished, ...late], onTime, isOnTime };
}

export const VIEWS = {
  'hr-review': 'HR 검토 대기',
  'leader-decision': '현업 리더 판단 대기',
  pending: '전체 대기',
  ai: `최근 ${AI_WINDOW_DAYS}일 AI 처리`,
  weekly: `최근 ${WEEK_DAYS}일 기한 도래`,
};

/** 입력 오류 — API 가 400(또는 지정한 상태 코드)으로 돌려준다 */
export class ApiError extends Error {
  constructor(status, code, message, fields) {
    super(message);
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}

const isDate = (v) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const str = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : v);

/** DB 행 → API 가 내보내는 모양 */
const toItem = (r, today = localDate()) => ({
  id: r.id,
  mission: r.mission,
  missionLabel: SHORT[r.mission] ?? r.mission,
  stage: r.stage,
  stageLabel: STAGES[r.stage]?.label ?? r.stage,
  subject: r.subject,
  detail: r.detail ?? '',
  aiStatus: r.ai_status ?? '',
  decisionLabel: r.decision_label ?? STAGES[r.stage]?.label ?? '',
  actionLabel: r.action_label ?? '보기',
  path: r.path ?? MISSION_PATH[r.mission] ?? '/',
  dueDate: r.due_date,
  overdue: r.stage !== 'done' && r.due_date < today,
  aiGeneratedAt: r.ai_generated_at,
  completedAt: r.completed_at,
  sourceRef: r.source_ref ?? null,
});

/** 등록 · 수정 입력 검증. partial 이면 들어온 칸만 본다. 통과하면 DB 열 이름으로 바꾼 값을 돌려준다 */
function validate(input, { partial }) {
  const fields = {};
  const out = {};
  const has = (k) => input[k] !== undefined;
  const need = (k) => !partial || has(k);

  if (need('mission')) {
    if (!MISSION_IDS.includes(input.mission))
      fields.mission = `다음 중 하나여야 합니다: ${MISSION_IDS.join(', ')}`;
    else out.mission = input.mission;
  }
  if (need('subject')) {
    const v = str(input.subject, 200);
    if (!v) fields.subject = '대상 / 안건을 입력하세요 (200자 이내)';
    else out.subject = v;
  }
  if (has('stage')) {
    if (partial) fields.stage = '단계는 POST /api/work-items/<id>/transition 으로 바꿉니다';
    else if (!['hr_review', 'leader_decision'].includes(input.stage))
      fields.stage = '등록할 때는 hr_review 또는 leader_decision 만 됩니다';
    else out.stage = input.stage;
  }
  if (need('dueDate')) {
    if (!isDate(input.dueDate)) fields.dueDate = 'YYYY-MM-DD 형식의 날짜여야 합니다';
    else out.due_date = input.dueDate;
  }
  for (const [key, col, max] of [
    ['detail', 'detail', 500],
    ['aiStatus', 'ai_status', 40],
    ['decisionLabel', 'decision_label', 40],
    ['actionLabel', 'action_label', 20],
    ['sourceRef', 'source_ref', 200],
  ]) {
    if (!has(key)) continue;
    if (input[key] !== null && typeof input[key] !== 'string') fields[key] = '글자여야 합니다';
    else out[col] = input[key] === null ? null : str(input[key], max);
  }
  if (has('path')) {
    if (
      typeof input.path !== 'string' ||
      !input.path.startsWith('/') ||
      input.path.startsWith('//')
    )
      fields.path = '앱 안의 경로여야 합니다 (예: /recruiting)';
    else out.path = str(input.path, 200);
  }
  if (Object.keys(fields).length)
    throw new ApiError(400, 'invalid_input', '입력값을 확인하세요', fields);
  return out;
}

/**
 * @param {object} env
 * @param {{ onboardingSummary?: () => Promise<{hires: number, avgRate: number} | null> }} [deps] 온보딩 카드에 실제 입사자 수치를 넣을 때
 */
export function createOverviewService(env = process.env, deps = {}) {
  const db = createStore(env, {
    name: 'overview',
    tables: [WORK_TABLE],
    seedWhenEmpty: WORK_TABLE,
    seed: () => ({ [WORK_TABLE]: buildOverviewSeed() }),
  });
  const rows = () => db.all(WORK_TABLE);
  const find = async (id) => {
    const row = (await rows()).find((r) => r.id === id);
    if (!row) throw new ApiError(404, 'not_found', `업무 항목이 없습니다: ${id}`);
    return row;
  };

  /** 대시보드: 지표 4개 · 미션 카드 5개 · 오늘 처리할 대기 목록 */
  async function getOverview() {
    const [all, info, onboarding] = await Promise.all([
      rows(),
      db.info(),
      deps.onboardingSummary?.().catch(() => null) ?? null,
    ]);
    const now = new Date();
    const today = localDate(now);
    const pending = all.filter((r) => r.stage !== 'done');
    const hr = pending.filter((r) => r.stage === 'hr_review');
    const leader = pending.filter((r) => r.stage === 'leader_decision');
    const countBy = (list) =>
      MISSIONS.map((m) => [m, list.filter((r) => r.mission === m.id).length]).filter(([, n]) => n);

    const aiRecent = aiRecentOf(all, now);
    const week = weeklyOf(all, now);
    const onTime = week.onTime;
    const denom = week.targets.length;
    const rate = denom ? Math.round((onTime.length / denom) * 100) : null;

    const kpis = [
      {
        id: 'hr-review',
        path: '/work-items?view=hr-review',
        label: 'HR 검토 대기 건수',
        value: hr.length,
        unit: '건',
        badge: hr.length
          ? { label: '확인 필요', tone: 'warning' }
          : { label: '대기 없음', tone: 'success' },
        description: 'AI 초안 생성 완료 후 담당자 검토 대기',
      },
      {
        id: 'leader-decision',
        path: '/work-items?view=leader-decision',
        label: '현업 리더 판단 대기',
        value: leader.length,
        unit: '건',
        badge: leader.length
          ? { label: '승인 요청', tone: 'info' }
          : { label: '대기 없음', tone: 'success' },
        description:
          countBy(leader)
            .map(([m, n]) => `${m.short} ${n}`)
            .join(' · ') || '리더 판단을 기다리는 건이 없습니다',
      },
      {
        id: 'ai-processed',
        path: '/work-items?view=ai',
        label: 'AI 분석 자동화 처리',
        value: aiRecent.length,
        unit: '건',
        badge: { label: 'AI 분석', tone: 'ai' },
        description: `최근 ${AI_WINDOW_DAYS}일 이력서·면담·평가 초안 생성`,
      },
      {
        id: 'weekly-completion',
        path: '/work-items?view=weekly',
        label: '주간 완료율',
        value: rate,
        unit: '%',
        badge:
          rate === null
            ? { label: '집계 대상 없음', tone: 'neutral' }
            : rate >= 90
              ? { label: '정상 진행', tone: 'success' }
              : { label: '지연 주의', tone: 'warning' },
        description: `최근 ${WEEK_DAYS}일 기한 도래 ${denom}건 중 기한 내 완료 ${onTime.length}건`,
      },
    ];

    const missions = MISSIONS.map((m) => {
      const mine = pending.filter((r) => r.mission === m.id);
      const h = mine.filter((r) => r.stage === 'hr_review').length;
      const l = mine.filter((r) => r.stage === 'leader_decision').length;
      const ai = aiRecent.filter((r) => r.mission === m.id).length;
      const badge = h
        ? { label: `HR 검토 ${h}건`, tone: 'warning' }
        : l
          ? { label: `리더 판단 ${l}건`, tone: 'info' }
          : { label: '대기 없음', tone: 'success' };
      const meta =
        m.id === 'onboarding' && onboarding
          ? `입사자 ${onboarding.hires}명 · 평균 완료율 ${onboarding.avgRate}%`
          : `${l ? `리더 판단 ${l}건 · ` : ''}최근 ${AI_WINDOW_DAYS}일 AI 처리 ${ai}건`;
      return {
        code: m.code,
        path: MISSION_PATH[m.id],
        title: m.title,
        description: m.description,
        badge,
        meta,
      };
    });

    // 오늘의 목록: 기한이 오늘이거나 지난 대기 건. 급한 것(기한 빠른 순)부터
    const queue = pending
      .filter((r) => r.due_date <= today)
      .sort(
        (a, b) =>
          a.due_date.localeCompare(b.due_date) ||
          a.stage.localeCompare(b.stage) ||
          a.id.localeCompare(b.id),
      )
      .map((r) => {
        const it = toItem(r, today);
        return {
          id: it.id,
          mission: it.missionLabel,
          path: it.path,
          subject: it.subject,
          detail: it.detail,
          aiStatus: it.aiStatus,
          decision: { label: it.decisionLabel, tone: STAGES[it.stage].tone },
          action: it.actionLabel,
          stage: it.stage,
          dueDate: it.dueDate,
          overdue: it.overdue,
        };
      });

    return {
      asOf: now.toISOString(),
      store: info.store,
      storeReason: info.reason ?? null,
      kpis,
      missions,
      queue,
      pendingTotal: pending.length,
    };
  }

  /** 목록. mission · stage · due(today | overdue | week | upcoming) · q(안건 검색) 로 거른다 */
  async function listItems({ view, mission, stage, due, q, limit } = {}) {
    if (view && !VIEWS[view])
      throw new ApiError(400, 'invalid_input', '입력값을 확인하세요', {
        view: Object.keys(VIEWS).join(' | '),
      });
    if (mission && !MISSION_IDS.includes(mission))
      throw new ApiError(400, 'invalid_input', '입력값을 확인하세요', {
        mission: `다음 중 하나여야 합니다: ${MISSION_IDS.join(', ')}`,
      });
    const stages = stage === 'pending' ? ['hr_review', 'leader_decision'] : stage ? [stage] : null;
    if (stages && stages.some((s) => !STAGES[s]))
      throw new ApiError(400, 'invalid_input', '입력값을 확인하세요', {
        stage: 'hr_review | leader_decision | done | pending',
      });
    if (due && !['today', 'overdue', 'week', 'upcoming'].includes(due))
      throw new ApiError(400, 'invalid_input', '입력값을 확인하세요', {
        due: 'today | overdue | week | upcoming',
      });
    const today = localDate();
    const weekEnd = new Date();
    weekEnd.setDate(weekEnd.getDate() + 6);
    const until = localDate(weekEnd);
    const now = new Date();
    const all = await rows();
    const week = view === 'weekly' ? weeklyOf(all, now) : null;
    // view = Overview 지표와 같은 범위 (지표를 눌렀을 때 그 숫자만큼 나온다)
    const base =
      view === 'hr-review'
        ? all.filter((r) => r.stage === 'hr_review')
        : view === 'leader-decision'
          ? all.filter((r) => r.stage === 'leader_decision')
          : view === 'pending'
            ? all.filter((r) => r.stage !== 'done')
            : view === 'ai'
              ? aiRecentOf(all, now)
              : week
                ? week.targets
                : all;
    const list = base
      .filter((r) => !mission || r.mission === mission)
      .filter((r) => !stages || stages.includes(r.stage))
      .filter(
        (r) =>
          !due ||
          (due === 'today'
            ? r.due_date === today
            : due === 'overdue'
              ? r.due_date < today && r.stage !== 'done'
              : due === 'week'
                ? r.due_date >= today && r.due_date <= until
                : r.due_date > today),
      )
      .filter((r) => !q || `${r.subject} ${r.detail ?? ''}`.includes(q))
      .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id));
    const max = Math.min(Math.max(Number(limit) || 100, 1), 500);
    return {
      view: view ?? null,
      viewLabel: view ? VIEWS[view] : null,
      total: list.length,
      ...(week ? { onTime: list.filter(week.isOnTime).length } : {}),
      items: list
        .slice(0, max)
        .map((r) => ({ ...toItem(r, today), ...(week ? { onTime: week.isOnTime(r) } : {}) })),
    };
  }

  async function getItem(id) {
    return toItem(await find(id));
  }

  /** 등록. AI 가 초안을 만든 시점에 미션 화면(또는 연동 스크립트)이 부른다 */
  async function createItem(input = {}) {
    const v = validate(input, { partial: false });
    if (typeof input.id === 'string' && input.id && (await rows()).some((r) => r.id === input.id)) {
      throw new ApiError(409, 'conflict', `이미 있는 id 입니다: ${input.id}`);
    }
    const row = {
      id:
        typeof input.id === 'string' && /^[\w:.-]{1,80}$/.test(input.id)
          ? input.id
          : `wi-${randomUUID().slice(0, 8)}`,
      mission: v.mission,
      stage: v.stage ?? 'hr_review',
      subject: v.subject,
      detail: v.detail ?? '',
      ai_status: v.ai_status ?? 'AI 분석 완료',
      decision_label: v.decision_label ?? STAGES[v.stage ?? 'hr_review'].label,
      action_label: v.action_label ?? '검토하기',
      path: v.path ?? MISSION_PATH[v.mission],
      due_date: v.due_date,
      ai_generated_at: new Date().toISOString(),
      completed_at: null,
      source_ref: v.source_ref ?? null,
    };
    await db.put(WORK_TABLE, [row]);
    return toItem(row);
  }

  /** 내용 수정 (단계는 transition 으로만 바꾼다) */
  async function updateItem(id, input = {}) {
    const row = await find(id);
    const v = validate(input, { partial: true });
    if (!Object.keys(v).length) throw new ApiError(400, 'invalid_input', '바꿀 값이 없습니다');
    const next = { ...row, ...v };
    await db.put(WORK_TABLE, [next]);
    return toItem(next);
  }

  /** 단계 전환. 규칙에 없는 전환은 409 */
  async function transition(id, { to, decisionLabel } = {}) {
    const row = await find(id);
    if (!STAGES[to])
      throw new ApiError(400, 'invalid_input', '입력값을 확인하세요', {
        to: 'hr_review | leader_decision | done',
      });
    if (row.stage === to) return toItem(row); // 같은 요청이 두 번 와도 결과가 같다
    if (!TRANSITIONS[row.stage].includes(to)) {
      throw new ApiError(
        409,
        'invalid_transition',
        `${STAGES[row.stage].label} 단계에서는 ${TRANSITIONS[row.stage].map((s) => STAGES[s].label).join(' · ')} 로만 바꿀 수 있습니다`,
      );
    }
    const label =
      typeof decisionLabel === 'string' && decisionLabel.trim()
        ? decisionLabel.trim().slice(0, 40)
        : to === 'done'
          ? '검토 완료'
          : STAGES[to].label;
    const next = {
      ...row,
      stage: to,
      decision_label: label,
      completed_at: to === 'done' ? new Date().toISOString() : null,
    };
    await db.put(WORK_TABLE, [next]);
    return toItem(next);
  }

  async function deleteItem(id) {
    await find(id);
    await db.del(WORK_TABLE, id);
    return { ok: true, id };
  }

  /** 다른 화면의 기록과 짝지은 항목을 만들거나 끝낸다 (예: 온보딩 미답변 질문). 실패해도 원래 동작을 막지 않게 호출 쪽에서 감싼다 */
  async function upsertLinked({ id, ...input }) {
    const exists = (await rows()).find((r) => r.id === id);
    return exists ? toItem(exists) : createItem({ id, ...input });
  }
  /** sourceRef 가 같은 항목이 없을 때만 등록한다 (정기 실행이 같은 일을 다시 만들지 않게). created 로 새로 만들었는지 알린다 */
  async function ensureLinked({ sourceRef, ...input }) {
    const exists = (await rows()).find((r) => r.source_ref === sourceRef);
    if (exists) return { ...toItem(exists), created: false };
    return { ...(await createItem({ ...input, sourceRef })), created: true };
  }
  async function completeLinked(id, decisionLabel) {
    const row = (await rows()).find((r) => r.id === id);
    if (!row || row.stage === 'done') return null;
    const next = {
      ...row,
      stage: 'done',
      decision_label: decisionLabel ?? '검토 완료',
      completed_at: new Date().toISOString(),
    };
    await db.put(WORK_TABLE, [next]);
    return toItem(next);
  }

  /**
   * 미션 화면의 기록(sourceRef)과 짝인 항목의 단계를 맞춘다. 짝이 없으면 새로 등록한다.
   * (채용 지원자 · 수습평가 대상자 · 오프보딩 보고서의 검토 단계가 바뀔 때 server/api.js 가 부른다)
   */
  async function syncLinked({ sourceRef, stage, decisionLabel, ...input }) {
    if (!STAGES[stage]) throw new ApiError(400, 'invalid_input', '입력값을 확인하세요');
    const row = (await rows()).find((r) => r.source_ref === sourceRef);
    if (!row) {
      const made = await createItem({
        ...input,
        sourceRef,
        decisionLabel,
        stage: stage === 'done' ? 'hr_review' : stage,
        dueDate: localDate(),
      });
      return stage === 'done' ? completeLinked(made.id, decisionLabel) : made;
    }
    if (row.stage === stage) return toItem(row);
    const next = {
      ...row,
      stage,
      decision_label: decisionLabel ?? STAGES[stage].label,
      completed_at: stage === 'done' ? new Date().toISOString() : null,
    };
    await db.put(WORK_TABLE, [next]);
    return toItem(next);
  }

  /** 데모 초기화: 업무 항목을 모두 지우고 오늘 기준 예시 데이터를 다시 넣는다 */
  async function reset() {
    const { store } = await db.reset();
    return { ok: true, store, count: (await rows()).length };
  }

  return {
    getOverview,
    listItems,
    getItem,
    createItem,
    updateItem,
    transition,
    deleteItem,
    upsertLinked,
    ensureLinked,
    completeLinked,
    syncLinked,
    reset,
  };
}
