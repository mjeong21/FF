// 채용 · 수습평가 · 원온원 · 오프보딩 화면의 기록과 쓰기 동작. 설계: docs/api-design.md 8절
// 저장소는 Supabase(docs/supabase-onboarding.sql 5절), 못 읽으면 메모리(예시 데이터)로 동작한다 (server/db.js).
// 열 이름은 API 필드 이름을 snake_case 로 바꾼 것이라 표 하나로 양쪽을 오간다.
// AI 분석 · 초안 생성 자체는 아직 연결돼 있지 않다 — 저장돼 있는 분석 결과를 보여 주고, 사람이 한 검토 · 판단을 기록한다.
import { randomUUID } from 'node:crypto';
import { offboarding } from './data/missions/offboarding.js';
import { oneOnOne } from './data/missions/oneOnOne.js';
import { probation } from './data/missions/probation.js';
import { recruiting } from './data/missions/recruiting.js';
import { createStore } from './db.js';
import { ApiError } from './overviewService.js';

// 테이블 → API 필드 (sortOrder 는 내보내지 않는다)
const TABLES = {
  recruiting_jobs: ['id', 'title', 'file', 'requirements'],
  recruiting_resumes: ['id', 'fileName', 'createdAt'],
  recruiting_candidates: [
    'id',
    'jobId',
    'name',
    'summary',
    'score',
    'status',
    'statusLabel',
    'analysis',
    'hrNote',
    'leaderNote',
    'leaderName',
    'decidedAt',
  ],
  probation_past_records: ['id', 'position', 'title', 'summary'],
  probation_targets: [
    'id',
    'name',
    'position',
    'team',
    'joinedAt',
    'dday',
    'status',
    'evaluators',
    'leaderName',
    'responses',
    'criteria',
    'results',
    'decision',
  ],
  one_on_one_records: [
    'id',
    'title',
    'date',
    'tags',
    'status',
    'summary',
    'aiQuestions',
    'generatedAt',
  ],
  one_on_one_actions: ['id', 'title', 'owner', 'due', 'status', 'recordId'],
  offboarding_interviews: ['id', 'org', 'tenure', 'date', 'category', 'summary'],
  offboarding_tasks: ['id', 'title', 'target', 'due', 'doneAt', 'status'],
};
const INSIGHTS = 'hr_mission_insights';

const snake = (k) => k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);
const toRow = (table, obj, sortOrder) =>
  Object.fromEntries([
    ...TABLES[table].map((k) => [snake(k), obj[k] ?? null]),
    ['sort_order', sortOrder ?? obj.sortOrder ?? 0],
  ]);
const fromRow = (table, row) => ({
  ...Object.fromEntries(TABLES[table].map((k) => [k, row[snake(k)] ?? null])),
  sortOrder: row.sort_order ?? 0,
});
const strip = ({ sortOrder: _s, ...rest }) => rest;

const ACTION_STATUS = {
  planned: { label: '진행 예정', tone: 'neutral' },
  doing: { label: '진행 중', tone: 'warning' },
  done: { label: '완료', tone: 'success' },
};
const actionKey = (label) =>
  Object.keys(ACTION_STATUS).find((k) => ACTION_STATUS[k].label === label) ?? 'planned';

// 채용 지원자 상태 전환: 지금 → 갈 수 있는 상태
const CANDIDATE_NEXT = {
  HR_REVIEW: ['LEADER_APPROVAL'],
  REVISION_REQUESTED: ['LEADER_APPROVAL'],
  LEADER_APPROVAL: ['APPROVED', 'ON_HOLD'],
  APPROVED: [],
  ON_HOLD: [],
};

/** 예시 데이터(server/data/missions/)를 테이블 행으로 바꾼다 */
export function buildMissionSeed() {
  const rows = (table, list) => list.map((o, i) => toRow(table, o, i));
  const insight = (mission, name, data) => ({
    id: `${mission}:${name}`,
    mission,
    data,
    updated_at: new Date().toISOString(),
  });
  return {
    recruiting_jobs: rows('recruiting_jobs', recruiting.jobs),
    recruiting_resumes: rows(
      'recruiting_resumes',
      recruiting.resumes.map((fileName, i) => ({
        id: `RS-${String(i + 1).padStart(3, '0')}`,
        fileName,
        createdAt: new Date().toISOString(),
      })),
    ),
    recruiting_candidates: rows(
      'recruiting_candidates',
      recruiting.candidates.map((c) => ({ ...c, jobId: recruiting.jobs[0].id })),
    ),
    probation_past_records: rows(
      'probation_past_records',
      probation.pastRecords.map((r, i) => ({ ...r, id: `PR-${i + 1}` })),
    ),
    probation_targets: rows('probation_targets', probation.targets),
    one_on_one_records: rows('one_on_one_records', oneOnOne.records),
    one_on_one_actions: rows(
      'one_on_one_actions',
      oneOnOne.actions.map((a) => ({ ...a, status: actionKey(a.status.label) })),
    ),
    offboarding_interviews: rows('offboarding_interviews', offboarding.interviews),
    offboarding_tasks: rows('offboarding_tasks', offboarding.tasks),
    [INSIGHTS]: [
      insight('one-on-one', 'sync', oneOnOne.sync),
      insight('one-on-one', 'keywords', oneOnOne.keywords),
      insight('one-on-one', 'team-issues', oneOnOne.teamIssues),
      insight('one-on-one', 'leaders', { items: oneOnOne.leaders }),
      insight('offboarding', 'reasons', offboarding.reasons),
      insight('offboarding', 'orgs', { items: offboarding.orgs }),
      insight('offboarding', 'pattern', { text: offboarding.pattern }),
      insight('offboarding', 'report', {
        ...offboarding.report,
        hrText: offboarding.report.aiDraft,
        deliveredAt: null,
      }),
    ],
  };
}

const invalid = (fields) => new ApiError(400, 'invalid_input', '입력값을 확인하세요', fields);
const text = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : null);
const isDate = (v) =>
  typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));

/**
 * @param {object} env
 * @param {{ onStage?: (e: object) => Promise<unknown> }} [hooks] 검토 단계가 바뀔 때 Overview 업무 항목과 맞춘다
 */
export function createMissionService(env = process.env, hooks = {}) {
  const db = createStore(env, {
    name: 'missions',
    tables: [...Object.keys(TABLES), INSIGHTS],
    seedWhenEmpty: 'recruiting_candidates',
    seed: buildMissionSeed,
  });

  const list = async (table) =>
    (await db.all(table))
      .map((r) => fromRow(table, r))
      .sort((a, b) => a.sortOrder - b.sortOrder || String(a.id).localeCompare(String(b.id)));
  const find = async (table, id, what) => {
    const all = await list(table);
    const one = all.find((r) => r.id === id);
    if (!one) throw new ApiError(404, 'not_found', `${what}이(가) 없습니다: ${id}`);
    return { one, all };
  };
  const save = async (table, obj) => {
    await db.put(table, [toRow(table, obj)]);
    return obj;
  };
  const insights = async (mission) =>
    Object.fromEntries(
      (await db.all(INSIGHTS))
        .filter((r) => r.mission === mission)
        .map((r) => [r.id.slice(mission.length + 1), r.data]),
    );
  const saveInsight = (mission, name, data) =>
    db.put(INSIGHTS, [
      { id: `${mission}:${name}`, mission, data, updated_at: new Date().toISOString() },
    ]);
  const store = async () => {
    const i = await db.info();
    return { store: i.store, storeReason: i.reason ?? null };
  };
  /** Overview 와 맞추는 일은 실패해도 원래 동작을 막지 않는다 */
  const notify = (event) =>
    Promise.resolve(hooks.onStage?.(event)).catch((e) =>
      console.warn(`[missions] Overview 업무 항목을 맞추지 못했습니다: ${e.message}`),
    );

  // ── 채용 ──────────────────────────────────────────────────────────────
  async function getRecruiting() {
    const [jobs, resumes, candidates, s] = await Promise.all([
      list('recruiting_jobs'),
      list('recruiting_resumes'),
      list('recruiting_candidates'),
      store(),
    ]);
    return {
      ...s,
      jobs: jobs.map(strip),
      resumes: resumes.map((r) => r.fileName),
      candidates: candidates.map(strip),
    };
  }

  async function updateJob(id, { requirements } = {}) {
    const { one } = await find('recruiting_jobs', id, '채용 공고');
    if (typeof requirements !== 'string') throw invalid({ requirements: '글자여야 합니다' });
    return strip(
      await save('recruiting_jobs', { ...one, requirements: requirements.slice(0, 4000) }),
    );
  }

  /** 이력서 파일 이름을 기록한다 (파일 내용은 받지 않는다) */
  async function addResumes({ files } = {}) {
    const names = (Array.isArray(files) ? files : [])
      .map((f) => text(f, 200))
      .filter(Boolean)
      .slice(0, 20);
    if (!names.length) throw invalid({ files: '파일 이름을 1개 이상 보내세요 (최대 20개)' });
    const existing = await list('recruiting_resumes');
    const base = existing.reduce((m, r) => Math.max(m, r.sortOrder), -1) + 1;
    const now = new Date().toISOString();
    await db.put(
      'recruiting_resumes',
      names.map((fileName, i) =>
        toRow(
          'recruiting_resumes',
          { id: `RS-${randomUUID().slice(0, 8)}`, fileName, createdAt: now },
          base + i,
        ),
      ),
    );
    return { added: names.length, resumes: [...existing.map((r) => r.fileName), ...names] };
  }

  /** «AI 적합성 분석 실행» — 분석 모델은 아직 연결 전이라 저장된 분석의 실행 시각만 새로 기록한다 */
  async function analyzeCandidates() {
    const candidates = await list('recruiting_candidates');
    const now = new Date().toISOString();
    const next = candidates.map((c) => ({ ...c, analysis: { ...c.analysis, generatedAt: now } }));
    await db.put(
      'recruiting_candidates',
      next.map((c) => toRow('recruiting_candidates', c)),
    );
    return { analyzed: next.length, simulated: true, candidates: next.map(strip) };
  }

  /** 메모 저장 · 상태 전환 (HR 검토 확정 → 리더 판단 → 승인 / 보류) */
  async function updateCandidate(id, input = {}) {
    const { one } = await find('recruiting_candidates', id, '지원자');
    const fields = {};
    const next = { ...one };
    for (const k of ['hrNote', 'leaderNote']) {
      if (input[k] === undefined) continue;
      if (typeof input[k] !== 'string') fields[k] = '글자여야 합니다';
      else next[k] = input[k].slice(0, 2000);
    }
    const to = input.status;
    if (to !== undefined && to !== one.status) {
      if (!CANDIDATE_NEXT[to]) fields.status = Object.keys(CANDIDATE_NEXT).join(' | ');
      else if (!CANDIDATE_NEXT[one.status].includes(to))
        throw new ApiError(
          409,
          'invalid_transition',
          CANDIDATE_NEXT[one.status].length
            ? `지금 상태(${one.status})에서는 ${CANDIDATE_NEXT[one.status].join(' · ')} 로만 바꿀 수 있습니다`
            : `이미 판단이 끝난 지원자입니다 (${one.status})`,
        );
      else if (to === 'LEADER_APPROVAL' && !next.hrNote.trim())
        fields.hrNote = 'HR 검토 메모를 입력해야 리더에게 전달할 수 있습니다';
    }
    if (Object.keys(fields).length) throw invalid(fields);
    if (to && to !== one.status) {
      next.status = to;
      next.statusLabel = to === 'APPROVED' ? '면접 승인 완료' : null;
      next.decidedAt = ['APPROVED', 'ON_HOLD'].includes(to) ? new Date().toISOString() : null;
    }
    await save('recruiting_candidates', next);
    if (next.status !== one.status) {
      const job = (await list('recruiting_jobs')).find((j) => j.id === next.jobId);
      await notify({
        sourceRef: `recruiting_candidates:${id}`,
        mission: 'recruiting',
        stage: next.status === 'LEADER_APPROVAL' ? 'leader_decision' : 'done',
        subject: `${next.name} · ${(job?.title ?? '채용').replace(/\s*\(.*\)$/, '')}`,
        detail: `JD 적합도 ${next.score}점 · HR 검토 확정`,
        decisionLabel:
          next.status === 'LEADER_APPROVAL'
            ? '리더 채용 판단 대기'
            : next.status === 'APPROVED'
              ? '면접 승인 완료'
              : '채용 판단 보류',
        actionLabel: '판단하기',
      });
    }
    return strip(next);
  }

  // ── 수습평가 ────────────────────────────────────────────────────────────
  async function getProbation() {
    const [pastRecords, targets, s] = await Promise.all([
      list('probation_past_records'),
      list('probation_targets'),
      store(),
    ]);
    return {
      ...s,
      positions: [...new Set(pastRecords.map((r) => r.position))],
      pastRecords: pastRecords.map(strip),
      targets: targets.map(strip),
    };
  }
  const target = async (id) => (await find('probation_targets', id, '평가 대상자')).one;

  /** «AI 평가 질문 재생성» — 생성 모델은 아직 연결 전이라 기준을 «확정 전»으로 되돌리고 시각만 새로 기록한다 */
  async function regenerateCriteria(id) {
    const t = await target(id);
    if (t.results)
      throw new ApiError(
        409,
        'conflict',
        '평가 응답이 수집된 이후에는 질문을 다시 만들 수 없습니다',
      );
    const next = {
      ...t,
      criteria: { ...t.criteria, generatedAt: new Date().toISOString(), confirmed: false },
      status: { label: '기준 확정 대기', tone: 'warning' },
    };
    return strip(await save('probation_targets', next));
  }

  async function confirmCriteria(id, { items } = {}) {
    const t = await target(id);
    if (t.criteria?.confirmed) throw new ApiError(409, 'conflict', '이미 확정된 평가 기준입니다');
    const clean = (Array.isArray(items) ? items : []).map((i) => ({
      title: text(i?.title, 100),
      question: text(i?.question, 500),
    }));
    if (!clean.length || clean.length > 10 || clean.some((i) => !i.title || !i.question))
      throw invalid({ items: '항목명과 평가 질문을 모두 채운 항목 1~10개가 필요합니다' });
    const next = {
      ...t,
      criteria: { ...t.criteria, items: clean, confirmed: true },
      status: t.results ? t.status : { label: '평가 진행 중', tone: 'info' },
    };
    return strip(await save('probation_targets', next));
  }

  /** 현업 리더의 최종 판단 (정규직 전환 승인 / 수습 연장) */
  async function decideProbation(id, { status, note } = {}) {
    const t = await target(id);
    if (!['approved', 'extended'].includes(status))
      throw invalid({ status: 'approved | extended' });
    if (!t.results)
      throw new ApiError(409, 'conflict', '평가 결과가 취합된 뒤에 판단할 수 있습니다');
    if (t.decision?.status !== 'pending')
      throw new ApiError(409, 'conflict', '이미 판단이 끝났습니다');
    const memo = text(note, 2000) ?? '';
    if (status === 'approved' && !memo)
      throw invalid({ note: '전환 여부와 판단 근거를 입력하세요' });
    const next = {
      ...t,
      decision: {
        status,
        note: memo,
        decidedBy: t.leaderName,
        decidedAt: new Date().toISOString(),
      },
      status:
        status === 'approved'
          ? { label: '전환 확정', tone: 'success' }
          : { label: '수습 연장', tone: 'warning' },
    };
    await save('probation_targets', next);
    await notify({
      sourceRef: `probation_targets:${id}`,
      mission: 'probation',
      stage: 'done',
      subject: `${t.name} · ${t.position} (수습 3개월)`,
      detail: '동료 · 리더 평가 취합 및 AI 요약 완료',
      decisionLabel: status === 'approved' ? '전환 승인 완료' : '수습 연장',
      actionLabel: '판단하기',
    });
    return strip(next);
  }

  // ── 원온원 ──────────────────────────────────────────────────────────────
  const toAction = (a) => ({
    ...strip(a),
    status: ACTION_STATUS[a.status] ?? ACTION_STATUS.planned,
  });
  async function getOneOnOne() {
    const [records, actions, ins, s] = await Promise.all([
      list('one_on_one_records'),
      list('one_on_one_actions'),
      insights('one-on-one'),
      store(),
    ]);
    return {
      ...s,
      sync: ins.sync ?? null,
      keywords: ins.keywords ?? { items: [] },
      teamIssues: ins['team-issues'] ?? { series: [], rows: [] },
      records: records.map(strip),
      actions: actions.map(toAction),
      leaders: ins.leaders?.items ?? [],
    };
  }

  /** «Notion 재동기화» — Notion 연동은 아직 없어 동기화 시각만 새로 기록한다 */
  async function resync() {
    const { sync } = await insights('one-on-one');
    const next = { ...sync, lastSyncedAt: new Date().toISOString() };
    await saveInsight('one-on-one', 'sync', next);
    return { simulated: true, sync: next };
  }

  async function createAction({ title, owner, due, recordId } = {}) {
    const fields = {};
    const t = text(title, 80);
    if (!t || t.length < 4) fields.title = '개선 과제를 4자 이상 80자 이내로 입력하세요';
    const { leaders } = await insights('one-on-one');
    const o = text(owner, 40);
    if (!o || (leaders?.items?.length && !leaders.items.includes(o)))
      fields.owner = '담당 리더를 선택하세요';
    if (!isDate(due)) fields.due = 'YYYY-MM-DD 형식의 날짜여야 합니다';
    if (Object.keys(fields).length) throw invalid(fields);
    const existing = await list('one_on_one_actions');
    const action = {
      id: `A-${randomUUID().slice(0, 8)}`,
      title: t,
      owner: o,
      due,
      status: 'planned',
      recordId: text(recordId, 40),
      sortOrder: existing.reduce((m, a) => Math.max(m, a.sortOrder), -1) + 1,
    };
    await save('one_on_one_actions', action);
    return toAction(action);
  }

  async function updateAction(id, { status } = {}) {
    const { one } = await find('one_on_one_actions', id, '후속 조치');
    if (!ACTION_STATUS[status]) throw invalid({ status: 'planned | doing | done' });
    return toAction(await save('one_on_one_actions', { ...one, status }));
  }

  // ── 오프보딩 ────────────────────────────────────────────────────────────
  async function getOffboarding() {
    const [interviews, tasks, ins, s] = await Promise.all([
      list('offboarding_interviews'),
      list('offboarding_tasks'),
      insights('offboarding'),
      store(),
    ]);
    return {
      ...s,
      reasons: ins.reasons ?? { window: '', total: 0, items: [] },
      orgs: ins.orgs?.items ?? [],
      pattern: ins.pattern?.text ?? '',
      interviews: interviews.map(strip),
      report: ins.report ?? null,
      tasks: tasks.map(strip),
    };
  }
  const report = async () => {
    const r = (await insights('offboarding')).report;
    if (!r) throw new ApiError(404, 'not_found', '보고서가 없습니다');
    return r;
  };
  const reportText = (hrText) => {
    const v = typeof hrText === 'string' ? hrText.slice(0, 8000) : null;
    if (!v?.trim()) throw invalid({ hrText: '보고서 내용을 입력하세요' });
    return v;
  };

  /** HR 이 고친 보고서 저장 (AI 초안 aiDraft 는 그대로 둔다) */
  async function saveReport({ hrText } = {}) {
    const r = await report();
    if (r.status === 'DELIVERED')
      throw new ApiError(409, 'conflict', '이미 리더에게 전달한 보고서입니다');
    const next = { ...r, hrText: reportText(hrText) };
    await saveInsight('offboarding', 'report', next);
    return { report: next };
  }

  /** 보고서와 «전달 대기» 과제를 리더에게 전달한다 */
  async function deliverReport({ hrText } = {}) {
    const r = await report();
    if (r.status === 'DELIVERED')
      throw new ApiError(409, 'conflict', '이미 리더에게 전달한 보고서입니다');
    const next = {
      ...r,
      hrText: reportText(hrText ?? r.hrText),
      status: 'DELIVERED',
      deliveredAt: new Date().toISOString(),
    };
    await saveInsight('offboarding', 'report', next);
    const tasks = (await list('offboarding_tasks')).map((t) =>
      t.status?.label === '전달 대기'
        ? { ...t, status: { label: '리더 확인 중', tone: 'warning' } }
        : t,
    );
    await db.put(
      'offboarding_tasks',
      tasks.map((t) => toRow('offboarding_tasks', t)),
    );
    await notify({
      sourceRef: 'hr_mission_insights:offboarding:report',
      mission: 'offboarding',
      stage: 'leader_decision',
      subject: '조직 개선 인사이트 보고서',
      detail: `퇴사 인터뷰 기반 · 개선 과제 ${tasks.length}건`,
      decisionLabel: '리더 확인 중',
      actionLabel: '확인하기',
    });
    return { report: next, tasks: tasks.map(strip) };
  }

  /** 데모 초기화: 네 화면의 기록을 모두 지우고 예시 데이터를 다시 넣는다 */
  async function reset() {
    const { store: s } = await db.reset();
    return { ok: true, store: s };
  }

  return {
    getRecruiting,
    updateJob,
    addResumes,
    analyzeCandidates,
    updateCandidate,
    getProbation,
    regenerateCriteria,
    confirmCriteria,
    decideProbation,
    getOneOnOne,
    resync,
    createAction,
    updateAction,
    getOffboarding,
    saveReport,
    deliverReport,
    reset,
  };
}
