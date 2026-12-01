// 채용 · 수습평가 · 원온원 · 오프보딩 화면의 기록과 쓰기 동작. 설계: docs/api-design.md 8절
// 저장소는 Supabase(docs/supabase-onboarding.sql 5절), 못 읽으면 메모리(예시 데이터)로 동작한다 (server/db.js).
// 열 이름은 API 필드 이름을 snake_case 로 바꾼 것이라 표 하나로 양쪽을 오간다.
// AI 분석 · 초안 생성은 작업(server/jobs/)으로 등록해 뒤에서 처리한다. 작업은 초안만 쓰고, 검토 단계는 사람이 바꾼다.
import { randomUUID } from 'node:crypto';
import { offboarding } from './data/missions/offboarding.js';
import { oneOnOne } from './data/missions/oneOnOne.js';
import { probation } from './data/missions/probation.js';
import { recruiting } from './data/missions/recruiting.js';
import { createStore } from './db.js';
import { J } from './jobs/store.js';
import { findLeftover, guessName, mask } from './masking.js';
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
 * @param {{ onStage?: Function, queue?: object, outbox?: object, audit?: object, bodies?: object, cipher?: object }} [hooks]
 *   onStage 검토 단계가 바뀔 때 Overview 업무 항목과 맞춘다 · queue 작업 큐(server/jobs/queue.js)
 *   outbox 알림(server/outbox.js) · audit 감사 기록(server/audit.js)
 *   bodies 이력서 본문 저장소(server/jobs/store.js) · cipher 개인정보 암호화(server/crypto.js)
 * 쓰기 함수의 마지막 인자 ctx = { role } 는 요청 헤더의 역할이다 (기록용)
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
  /** 작업을 등록한다. 큐가 없거나 등록에 실패해도 원래 동작은 막지 않는다 (job: null → simulated) */
  const enqueue = async (type, targetRef, payload, requestedBy = null) => {
    if (!hooks.queue) return null;
    try {
      return (await hooks.queue.enqueue({ type, targetRef, payload, requestedBy })).job;
    } catch (e) {
      console.warn(`[missions] 작업을 등록하지 못했습니다 (${type}): ${e.message}`);
      return null;
    }
  };
  /** 알림을 쌓는다. 실패해도 원래 동작은 막지 않는다 */
  const alert = async (recipients, note) => {
    if (!hooks.outbox) return [];
    try {
      return await hooks.outbox.enqueueAll(recipients, note);
    } catch (e) {
      console.warn(`[missions] 알림을 쌓지 못했습니다 (${note.kind}): ${e.message}`);
      return [];
    }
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

  // ── 이력서 본문 (가림 · 암호화) — 설계: docs/jobs-design.md 4절 ─────────────────
  const LEFTOVER = { rrn: '주민번호', email: '이메일', phone: '전화번호' };
  const leftoverError = (kinds) =>
    invalid({
      text: `가린 뒤에도 ${kinds.map((k) => LEFTOVER[k]).join(' · ')} 모양의 글자가 남아 있습니다`,
    });
  const bodyRows = async () => (hooks.bodies ? hooks.bodies.all(J.resumeBodies) : []);
  const bodyRow = async (id) => {
    const row = (await bodyRows()).find((r) => r.id === id);
    if (!row) throw new ApiError(404, 'not_found', `본문이 저장된 이력서가 없습니다: ${id}`);
    return row;
  };
  const toResume = (r, fileName = null) => ({
    id: r.id,
    fileName,
    candidateId: r.candidate_id ?? null,
    jobId: r.job_id ?? null,
    alias: r.alias ?? null,
    maskedText: r.masked_text,
    maskReport: r.mask_report ?? {},
    maskConfirmedAt: r.mask_confirmed_at ?? null,
    hasOriginal: Boolean(r.raw_enc),
    updatedAt: r.updated_at,
  });
  const needCipher = () => {
    if (!hooks.bodies || !hooks.cipher?.ready)
      throw new ApiError(
        503,
        'encryption_unavailable',
        `이력서 본문을 저장할 수 없습니다 — ${hooks.cipher?.reason ?? '암호화 설정이 없습니다'}. 평문으로는 저장하지 않습니다`,
      );
  };

  /**
   * 이력서를 등록한다. files 의 원소가
   *   문자열(파일 이름)이면 지금까지처럼 이름만 기록하고,
   *   { name, text, applicantName? } 이면 본문을 가려 저장하고 지원자를 만든다 (분석은 가림 확인 뒤에 한다).
   * 원문은 암호문으로만 저장한다. 키가 없으면 본문 저장을 거절한다 (503)
   */
  async function addResumes({ files, jobId } = {}) {
    const items = (Array.isArray(files) ? files : []).slice(0, 20).map((f) =>
      typeof f === 'string'
        ? { name: text(f, 200), body: null }
        : {
            name: text(f?.name, 200),
            body: typeof f?.text === 'string' ? f.text.replace(/\r\n?/g, '\n').trim() : null,
            applicantName: text(f?.applicantName, 20),
          },
    );
    if (!items.length || items.some((f) => !f.name))
      throw invalid({ files: '파일 이름을 1개 이상 보내세요 (최대 20개)' });
    const withBody = items.filter((f) => f.body !== null);
    if (withBody.some((f) => f.body.length < 30 || f.body.length > 200_000))
      throw invalid({ files: '본문(text)은 30자 이상 20만 자 이하여야 합니다' });

    const [existing, jobs, candidates, bodies] = await Promise.all([
      list('recruiting_resumes'),
      list('recruiting_jobs'),
      list('recruiting_candidates'),
      withBody.length ? bodyRows() : [],
    ]);
    let job = null;
    if (withBody.length) {
      needCipher();
      job = jobId ? jobs.find((j) => j.id === jobId) : jobs[0];
      if (!job) throw invalid({ jobId: '없는 채용 공고입니다' });
    }

    const base = existing.reduce((m, r) => Math.max(m, r.sortOrder), -1) + 1;
    const now = new Date().toISOString();
    const code = job?.id.replace(/^JD-/, '') ?? '';
    let seq = bodies.filter((b) => b.job_id === job?.id).length;
    let candidateNo = candidates.reduce(
      (m, c) => Math.max(m, Number(c.id.replace(/\D/g, '')) || 0),
      1000,
    );
    const candidateOrder = candidates.reduce((m, c) => Math.max(m, c.sortOrder), -1);
    const leaderName = candidates.find((c) => c.jobId === job?.id)?.leaderName ?? '현업 리더';

    const resumeRows = [];
    const bodyOut = [];
    const made = [];
    const masked = [];
    for (const [i, f] of items.entries()) {
      const id = `RS-${randomUUID().slice(0, 8)}`;
      if (f.body === null) {
        resumeRows.push(
          toRow('recruiting_resumes', { id, fileName: f.name, createdAt: now }, base + i),
        );
        continue;
      }
      seq += 1;
      candidateNo += 1;
      const alias = `지원자-${code}-${String(seq).padStart(3, '0')}`;
      const name = f.applicantName ?? guessName(f.name, f.body);
      const m = mask(f.body, { name, alias });
      const left = findLeftover(m.maskedText);
      if (left.length) throw leftoverError(left);
      // 파일 이름에 든 이름도 번호로 바꾼다
      const fileName = `${alias}${f.name.match(/\.[A-Za-z0-9]{1,5}$/)?.[0] ?? ''}`;
      const candidate = {
        id: `C-${candidateNo}`,
        jobId: job.id,
        name: name ?? alias,
        summary: '이력서 접수 · 분석 전',
        score: 0,
        status: 'HR_REVIEW',
        statusLabel: null,
        // 화면이 바로 map 을 부르므로 빈 뼈대를 넣어 둔다
        analysis: { generatedAt: null, requirements: [], questions: [] },
        hrNote: '',
        leaderNote: '',
        leaderName,
        decidedAt: null,
      };
      resumeRows.push(toRow('recruiting_resumes', { id, fileName, createdAt: now }, base + i));
      made.push(toRow('recruiting_candidates', candidate, candidateOrder + made.length + 1));
      bodyOut.push({
        id,
        candidate_id: candidate.id,
        job_id: job.id,
        alias,
        masked_text: m.maskedText,
        mask_report: m.report,
        mask_confirmed_at: null,
        mask_confirmed_role: null,
        raw_text: null, // 가림 확인 때 채운다 (규칙이 놓친 값이 평문으로 남지 않게)
        pii_enc: null,
        raw_enc: hooks.cipher.encrypt(f.body, `${J.resumeBodies}:${id}:raw`),
        enc_key_id: hooks.cipher.keyId,
        created_at: now,
        updated_at: now,
      });
      masked.push({
        id,
        name: fileName,
        alias,
        candidateId: candidate.id,
        report: m.report,
        confirmed: false,
      });
    }
    // 본문(암호문)을 먼저 쓴다 — 실패하면 지원자를 만들지 않는다
    if (bodyOut.length) await hooks.bodies.put(J.resumeBodies, bodyOut);
    await db.put('recruiting_resumes', resumeRows);
    if (made.length) await db.put('recruiting_candidates', made);
    return {
      added: items.length,
      resumes: [...existing.map((r) => r.fileName), ...resumeRows.map((r) => r.file_name)],
      candidates: made.map((r) => strip(fromRow('recruiting_candidates', r))),
      masked,
    };
  }

  /** 가린 본문 보기 (원문은 getOriginal) */
  async function getResume(id) {
    const row = await bodyRow(id);
    const meta = (await list('recruiting_resumes')).find((r) => r.id === id);
    return toResume(row, meta?.fileName ?? null);
  }

  /** HR 담당자가 가린 본문을 고친다 (회사 · 학교 이름을 업종으로 바꾸는 등). 고치면 가림 확인이 풀린다 */
  async function updateMaskedText(id, { maskedText } = {}) {
    const row = await bodyRow(id);
    const next = typeof maskedText === 'string' ? maskedText.replace(/\r\n?/g, '\n').trim() : '';
    if (next.length < 30 || next.length > 200_000)
      throw invalid({ maskedText: '가린 본문은 30자 이상 20만 자 이하여야 합니다' });
    const left = findLeftover(next);
    if (left.length) throw leftoverError(left);
    const saved = {
      ...row,
      masked_text: next,
      mask_confirmed_at: null,
      mask_confirmed_role: null,
      raw_text: null,
      pii_enc: null,
      updated_at: new Date().toISOString(),
    };
    await hooks.bodies.put(J.resumeBodies, [saved]);
    return toResume(saved);
  }

  /**
   * «가림 확인» — 이 뒤부터 분석할 수 있다. extraPii 는 규칙이 놓쳐 HR 담당자가 직접 짚은 개인정보 문자열이다.
   * 이때 원문에서 개인정보 자리를 표식으로 바꾼 본문(raw_text)과 값별 암호문(pii_enc)을 만든다
   */
  async function confirmMask(id, { extraPii } = {}, ctx = {}) {
    const row = await bodyRow(id);
    const extra = (Array.isArray(extraPii) ? extraPii : [])
      .map((x) => (typeof x === 'string' ? x.trim() : ''))
      .filter((x) => x.length >= 2)
      .slice(0, 50);
    const left = findLeftover(row.masked_text);
    if (left.length) throw leftoverError(left);
    const still = extra.filter((x) => row.masked_text.includes(x));
    if (still.length)
      throw invalid({
        extraPii: `가린 본문에 아직 남아 있는 값이 ${still.length}개 있습니다. 본문을 먼저 고치세요`,
      });
    const now = new Date().toISOString();
    const saved = {
      ...row,
      mask_confirmed_at: now,
      mask_confirmed_role: ctx.role ?? null,
      updated_at: now,
    };
    if (row.raw_enc) {
      needCipher();
      const aad = (suffix) => `${J.resumeBodies}:${id}:${suffix}`;
      const raw = hooks.cipher.decrypt(row.raw_enc, aad('raw'));
      const m = mask(raw, { alias: row.alias ?? '', extra });
      saved.raw_text = m.rawTagged;
      saved.pii_enc = m.pii.map((p) => ({
        n: p.n,
        kind: p.kind,
        value: hooks.cipher.encrypt(p.value, aad(`${p.kind}:${p.n}`)),
      }));
      saved.enc_key_id = hooks.cipher.keyId;
    }
    await hooks.bodies.put(J.resumeBodies, [saved]);
    await hooks.audit?.record({
      resourceRef: `${J.resumeBodies}:${id}`,
      action: 'resume.mask.confirm',
      role: ctx.role ?? null,
      detail: { extra: extra.length },
    });
    return toResume(saved);
  }

  /** 원문 보기 (복호화). 볼 때마다 기록을 남긴다 */
  async function getOriginal(id, ctx = {}) {
    const row = await bodyRow(id);
    if (!row.raw_enc) throw new ApiError(404, 'not_found', '원문이 저장되지 않은 이력서입니다');
    needCipher();
    const aad = (suffix) => `${J.resumeBodies}:${id}:${suffix}`;
    const original = hooks.cipher.decrypt(row.raw_enc, aad('raw'));
    const pii = (row.pii_enc ?? []).map((p) => ({
      kind: p.kind,
      value: hooks.cipher.decrypt(p.value, aad(`${p.kind}:${p.n}`)),
    }));
    await hooks.audit?.record({
      resourceRef: `${J.resumeBodies}:${id}`,
      action: 'resume.original.view',
      role: ctx.role ?? null,
    });
    return { id, text: original, pii };
  }

  /** 키 교체: 옛 키(AES_256_ENCRYPTION_KEY_PREV)로 만든 암호문을 지금 키로 다시 쓴다. 다시 쓴 이력서 수 */
  async function rotateResumeKeys() {
    needCipher();
    const { cipher } = hooks;
    let rotated = 0;
    for (const row of await bodyRows()) {
      if (!row.raw_enc || cipher.isCurrent(row.raw_enc)) continue;
      const aad = (suffix) => `${J.resumeBodies}:${row.id}:${suffix}`;
      await hooks.bodies.put(J.resumeBodies, [
        {
          ...row,
          raw_enc: cipher.encrypt(cipher.decrypt(row.raw_enc, aad('raw')), aad('raw')),
          pii_enc: (row.pii_enc ?? []).map((p) => ({
            ...p,
            value: cipher.encrypt(
              cipher.decrypt(p.value, aad(`${p.kind}:${p.n}`)),
              aad(`${p.kind}:${p.n}`),
            ),
          })),
          enc_key_id: cipher.keyId,
          updated_at: new Date().toISOString(),
        },
      ]);
      rotated += 1;
    }
    return { rotated };
  }

  const ANALYZABLE = ['HR_REVIEW', 'REVISION_REQUESTED'];

  /**
   * «AI 적합성 분석 실행» — 분석 작업(recruiting.analyze)을 지원자마다 하나씩 등록한다.
   * 가린 본문이 있고 가림 확인이 끝난 지원자만 분석한다. 나머지는 skipped 에 이유와 함께 들어간다.
   * analyzed = 작업을 등록한 지원자 수 (분석이 끝난 수가 아니다). 결과는 작업이 끝난 뒤 지원자 기록에 반영된다
   */
  async function analyzeCandidates({ candidateIds } = {}, ctx = {}) {
    const [candidates, bodies] = await Promise.all([list('recruiting_candidates'), bodyRows()]);
    const only = Array.isArray(candidateIds) && candidateIds.length ? new Set(candidateIds) : null;
    const jobs = [];
    const skipped = [];
    for (const c of candidates) {
      if (only ? !only.has(c.id) : !ANALYZABLE.includes(c.status)) continue;
      const body = bodies.find((b) => b.candidate_id === c.id);
      const reason = !ANALYZABLE.includes(c.status)
        ? 'not_in_review'
        : !body
          ? 'no_resume_text'
          : !body.mask_confirmed_at
            ? 'mask_unconfirmed'
            : null;
      if (reason) {
        skipped.push({ id: c.id, reason });
        continue;
      }
      const job = await enqueue(
        'recruiting.analyze',
        `recruiting_candidates:${c.id}`,
        { candidateId: c.id },
        ctx.requestedBy ?? ctx.role ?? null,
      );
      if (job) jobs.push(job);
      else skipped.push({ id: c.id, reason: 'queue_unavailable' });
    }
    return {
      analyzed: jobs.length,
      simulated: jobs.length === 0,
      candidates: candidates.map(strip),
      jobs,
      skipped,
    };
  }

  /** JD 의 자격 요건 글을 요건 목록으로 나눈다 ("[필수] A / B / C") */
  const splitRequirements = (requirements) =>
    String(requirements ?? '')
      // 잘못 붙여 넣은 주소는 "/" 에서 쪼개져 요건처럼 보이므로 먼저 뺀다
      .replace(/https?:\/\/[A-Za-z0-9.\-_:@%]*\/?/g, ' ')
      .replace(/\[(필수|우대)\]/g, '')
      .split(/\s*\/\s*|\n+/)
      .map((x) => x.trim())
      .filter((x) => /[가-힣A-Za-z]{2}/.test(x))
      .slice(0, 12);

  /** 작업용: 분석에 넣을 자료. AI 에는 가린 본문과 공고 요건만 들어간다 (이름 · 연락처 · 처우 없음) */
  async function analysisInput(candidateId) {
    const { one: c } = await find('recruiting_candidates', candidateId, '지원자');
    const job = (await list('recruiting_jobs')).find((j) => j.id === c.jobId);
    const body = (await bodyRows()).find((b) => b.candidate_id === candidateId);
    const requirements = splitRequirements(job?.requirements);
    return {
      jobTitle: job?.title ?? '',
      requirements,
      maskedText: body?.masked_text ?? '',
      locked: !ANALYZABLE.includes(c.status)
        ? `검토가 끝난 지원자입니다 (${c.status})`
        : !body?.mask_confirmed_at
          ? '가림 확인이 되지 않은 이력서입니다'
          : !requirements.length
            ? '채용 공고에 자격 요건이 없습니다'
            : null,
    };
  }

  /**
   * 작업용: 분석 초안을 반영한다. 검토 단계(status)는 바꾸지 않는다 — 판단은 사람이 한다.
   * 점수는 AI 가 매기지 않고 충족한 요건 수 ÷ 전체 요건 수로 계산한다. 그 사이 검토가 끝났으면 반영하지 않고 null
   */
  async function applyAnalysis(candidateId, { requirements, questions, headline }) {
    const { one: c } = await find('recruiting_candidates', candidateId, '지원자');
    if (!ANALYZABLE.includes(c.status)) return null;
    const met = requirements.filter((r) => r.result === 'met').length;
    return strip(
      await save('recruiting_candidates', {
        ...c,
        score: requirements.length ? Math.round((met / requirements.length) * 100) : 0,
        summary: c.summary === '이력서 접수 · 분석 전' && headline ? headline : c.summary,
        analysis: { generatedAt: new Date().toISOString(), requirements, questions },
      }),
    );
  }

  /** 메모 저장 · 상태 전환 (HR 검토 확정 → 리더 판단 → 승인 / 보류) */
  async function updateCandidate(id, input = {}, ctx = {}) {
    const { one } = await find('recruiting_candidates', id, '지원자');
    const fields = {};
    const next = { ...one };
    for (const k of ['hrNote', 'leaderNote']) {
      if (input[k] === undefined) continue;
      if (typeof input[k] !== 'string') fields[k] = '글자여야 합니다';
      else next[k] = input[k].slice(0, 2000);
    }
    const to = input.status;
    // 역할 헤더가 왔으면 메모 · 전환이 그 역할의 것인지 확인한다 (경로만으로는 가릴 수 없어 여기서 한다)
    if (ctx.role) {
      const needs =
        input.leaderNote !== undefined || ['APPROVED', 'ON_HOLD'].includes(to)
          ? 'leader'
          : input.hrNote !== undefined || to === 'LEADER_APPROVAL'
            ? 'hr'
            : null;
      if (needs && needs !== ctx.role)
        throw new ApiError(
          403,
          'forbidden_role',
          needs === 'hr'
            ? 'HR 담당자만 할 수 있는 동작입니다'
            : '현업 리더만 할 수 있는 동작입니다',
        );
    }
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
      await hooks.audit?.record({
        resourceRef: `recruiting_candidates:${id}`,
        action: 'candidate.status',
        role: ctx.role ?? null,
        detail: { from: one.status, to: next.status },
      });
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

  /** 정기 실행용: 리더 판단을 기다리는 지원자 */
  async function candidatesWaitingLeader() {
    const [candidates, jobs] = await Promise.all([
      list('recruiting_candidates'),
      list('recruiting_jobs'),
    ]);
    return candidates
      .filter((c) => c.status === 'LEADER_APPROVAL')
      .map((c) => ({
        id: c.id,
        leaderName: c.leaderName,
        jobTitle: (jobs.find((j) => j.id === c.jobId)?.title ?? '채용').replace(/\s*\(.*\)$/, ''),
      }));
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

  /** «AI 평가 질문 재생성» — 기준을 «확정 전»으로 되돌리고 초안 생성 작업(probation.criteria)을 등록한다 */
  async function regenerateCriteria(id, ctx = {}) {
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
    await save('probation_targets', next);
    const job = await enqueue(
      'probation.criteria',
      `probation_targets:${id}`,
      { targetId: id },
      ctx.requestedBy ?? ctx.role ?? null,
    );
    return { ...strip(next), job, simulated: !job };
  }

  /** 작업용: 질문 초안을 만들 때 AI 에 넣을 자료 (이름 · 평가 내용은 넣지 않는다) */
  async function criteriaInput(id) {
    const t = await target(id);
    const past = (await list('probation_past_records')).filter((r) => r.position === t.position);
    return {
      position: t.position,
      team: t.team,
      pastRecords: past.map((r) => ({ title: r.title, summary: r.summary })),
      currentItems: t.criteria?.items ?? [],
      locked: t.results
        ? '평가 응답이 수집돼 질문을 바꾸지 않습니다'
        : t.criteria?.confirmed
          ? '이미 확정된 평가 기준입니다'
          : null,
    };
  }

  /** 작업용: 만든 초안을 반영한다. 그 사이 확정됐거나 평가가 시작됐으면 반영하지 않고 null */
  async function applyCriteriaDraft(id, items) {
    const t = await target(id);
    if (t.results || t.criteria?.confirmed) return null;
    return strip(
      await save('probation_targets', {
        ...t,
        criteria: { ...t.criteria, items, generatedAt: new Date().toISOString(), confirmed: false },
      }),
    );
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
    await save('probation_targets', next);
    const notifications = await alert(
      String(t.evaluators ?? '')
        .split(',')
        .map((x) => x.trim()),
      {
        kind: 'probation.request',
        title: `수습 평가 요청 · ${t.position} (${t.team})`,
        body: `평가 항목 ${clean.length}개가 확정됐습니다. 평가 폼에 응답해 주세요.`,
        sourceRef: `probation_targets:${id}`,
        path: '/probation',
      },
    );
    return { ...strip(next), notifications };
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

  /** 정기 실행용: 기준이 확정됐고 평가 응답이 덜 모인 대상자와 수습 종료까지 남은 날 (수습 3개월) */
  async function probationDeadlines(today) {
    return (await list('probation_targets'))
      .filter(
        (t) =>
          t.criteria?.confirmed &&
          !t.results &&
          isDate(t.joinedAt) &&
          (t.responses?.done ?? 0) < (t.responses?.total ?? 0),
      )
      .map((t) => {
        const end = new Date(`${t.joinedAt}T00:00:00Z`);
        end.setUTCMonth(end.getUTCMonth() + 3);
        const endDate = end.toISOString().slice(0, 10);
        return {
          id: t.id,
          name: t.name,
          position: t.position,
          team: t.team,
          responses: t.responses,
          evaluators: String(t.evaluators ?? '')
            .split(',')
            .map((x) => x.trim())
            .filter(Boolean),
          endDate,
          daysLeft: Math.round((Date.parse(endDate) - Date.parse(today)) / 86400_000),
        };
      });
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

  /** 정기 실행용: 기한이 지났는데 끝나지 않은 후속 조치 */
  async function overdueActions(today) {
    return (await list('one_on_one_actions'))
      .filter((a) => a.status !== 'done' && isDate(a.due) && a.due < today)
      .map((a) => ({ id: a.id, title: a.title, owner: a.owner, due: a.due }));
  }

  /**
   * «Notion 재동기화» — 동기화 작업(one-on-one.sync)을 등록한다. 기록과 동기화 시각은 작업이 끝난 뒤 바뀐다.
   * 실제 노션 연동은 없고, 작업은 데이터팩의 가공 기록을 읽는다 (server/sources/oneOnOne.js)
   */
  async function resync(ctx = {}) {
    const { sync } = await insights('one-on-one');
    const job = await enqueue(
      'one-on-one.sync',
      'hr_mission_insights:one-on-one:sync',
      {},
      ctx.requestedBy ?? ctx.role ?? null,
    );
    if (job) return { simulated: false, sync, job };
    // 작업을 등록하지 못하면 지금까지처럼 시각만 기록한다
    const next = { ...sync, lastSyncedAt: new Date().toISOString() };
    await saveInsight('one-on-one', 'sync', next);
    return { simulated: true, sync: next, job: null };
  }

  /**
   * 작업용: 읽어 온 면담 기록을 화면 기록에 넣는다 (본문은 저장하지 않는다). records 가 null 이면 시각만 기록한다.
   * 이미 있는 기록은 건드리지 않는다. pending = 아직 요약이 없는 기록 id
   */
  async function applySync(records, { source }) {
    const { sync } = await insights('one-on-one');
    const now = new Date().toISOString();
    if (!records) {
      await saveInsight('one-on-one', 'sync', { ...sync, lastSyncedAt: now });
      return { added: 0, total: 0, pending: [] };
    }
    const existing = await list('one_on_one_records');
    const have = new Set(existing.map((r) => r.id));
    const base = existing.reduce((m, r) => Math.max(m, r.sortOrder), -1) + 1;
    const fresh = records
      .filter((r) => !have.has(r.id))
      .map((r, i) => ({
        id: r.id,
        title: `${r.team} · 1on1 ${r.round} (${r.memberNo})`,
        date: r.date,
        tags: [],
        status: { label: '분석 대기', tone: 'neutral' },
        summary: 'AI 요약을 기다리는 중입니다.',
        aiQuestions: [],
        generatedAt: null,
        sortOrder: base + i,
      }));
    if (fresh.length)
      await db.put(
        'one_on_one_records',
        fresh.map((r) => toRow('one_on_one_records', r)),
      );
    const all = [...existing, ...fresh];
    await saveInsight('one-on-one', 'sync', {
      ...sync,
      source,
      window: '전체',
      count: all.length,
      healthy: true,
      lastSyncedAt: now,
    });
    const ids = new Set(records.map((r) => r.id));
    return {
      added: fresh.length,
      total: all.length,
      pending: all.filter((r) => ids.has(r.id) && !r.generatedAt).map((r) => r.id),
    };
  }

  /** 작업용: 지금 쓰는 주제어 (AI 가 같은 표현을 다시 쓰게) */
  async function keywordLabels() {
    const { keywords } = await insights('one-on-one');
    return (keywords?.items ?? []).map((k) => k.label);
  }

  /**
   * 작업용: 기록 한 건의 요약 카드 초안을 반영하고 주제 · 팀별 집계를 다시 낸다. 기록이 없으면 null.
   * 분석 둘이 동시에 끝나도 집계가 어긋나지 않게 한 번에 하나씩 반영한다
   */
  let analysisChain = Promise.resolve();
  function applyRecordAnalysis(id, analysis, meta) {
    const run = analysisChain.then(() => applyRecordAnalysisNow(id, analysis, meta));
    analysisChain = run.catch(() => {});
    return run;
  }
  async function applyRecordAnalysisNow(
    id,
    { summary, tags, questions, issues, needsAction },
    { team },
  ) {
    const all = await list('one_on_one_records');
    const one = all.find((r) => r.id === id);
    if (!one) return null;
    const now = new Date().toISOString();
    const next = {
      ...one,
      summary,
      tags,
      aiQuestions: questions,
      status: needsAction
        ? { label: '조치 필요', tone: 'warning' }
        : { label: '검토 중', tone: 'info' },
      generatedAt: now,
    };
    await save('one_on_one_records', next);

    // 기록마다 한 행씩 남긴다 (한 덩어리로 두면 동시에 쓸 때 서로 덮어쓴다)
    await saveInsight('one-on-one', `meta:${id}`, { team, issues });
    const ins = await insights('one-on-one');
    // 주제어: 화면에 있는 모든 기록의 주제어를 센다
    const counts = new Map();
    for (const r of all.map((r) => (r.id === id ? next : r)))
      for (const t of r.tags ?? []) counts.set(t, (counts.get(t) ?? 0) + 1);
    const items = [...counts.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 6)
      .map(([label, count]) => ({ label, count }));
    await saveInsight('one-on-one', 'keywords', {
      generatedAt: now,
      items,
      evidence: `면담 기록 ${all.length}건의 요약에서 가장 많이 나온 주제는 ${items
        .slice(0, 2)
        .map((k) => `'${k.label}'(${k.count}건)`)
        .join(', ')}입니다.`,
    });
    // 팀별 이슈: 분석한 기록마다 남겨 둔 이슈 수를 팀으로 묶는다
    const byTeam = new Map();
    for (const [key, m] of Object.entries(ins)) {
      if (!key.startsWith('meta:')) continue;
      const t = byTeam.get(m.team) ?? { n: 0, process: 0, communication: 0, growth: 0 };
      t.n += 1;
      for (const k of ['process', 'communication', 'growth']) t[k] += m.issues?.[k] ?? 0;
      byTeam.set(m.team, t);
    }
    await saveInsight('one-on-one', 'team-issues', {
      series: ins['team-issues']?.series ?? [
        { key: 'process', label: '업무 프로세스' },
        { key: 'communication', label: '커뮤니케이션' },
        { key: 'growth', label: '성장·보상' },
      ],
      rows: [...byTeam.entries()].map(([name, t]) => ({
        label: `${name} (${t.n}건)`,
        values: { process: t.process, communication: t.communication, growth: t.growth },
      })),
    });
    return strip(next);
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
    const notifications = await alert([o], {
      kind: 'one-on-one.action',
      title: `후속 조치 담당 지정 · ${t}`,
      body: `기한 ${due}`,
      sourceRef: `one_on_one_actions:${action.id}`,
      path: '/one-on-one',
    });
    return { ...toAction(action), notifications };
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
    const delivered = tasks.filter((t) => t.status?.label === '리더 확인 중');
    const notifications = await alert(
      delivered.length ? delivered.map((t) => t.target) : ['현업 리더'],
      {
        kind: 'offboarding.report',
        title: '조직 개선 인사이트 보고서 전달',
        body: `개선 과제 ${delivered.length}건을 확인해 주세요.`,
        sourceRef: 'hr_mission_insights:offboarding:report',
        path: '/offboarding',
      },
    );
    return { report: next, tasks: tasks.map(strip), notifications };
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
    getResume,
    updateMaskedText,
    confirmMask,
    getOriginal,
    rotateResumeKeys,
    analyzeCandidates,
    analysisInput,
    applyAnalysis,
    updateCandidate,
    candidatesWaitingLeader,
    getProbation,
    regenerateCriteria,
    criteriaInput,
    applyCriteriaDraft,
    confirmCriteria,
    decideProbation,
    probationDeadlines,
    getOneOnOne,
    resync,
    applySync,
    keywordLabels,
    applyRecordAnalysis,
    overdueActions,
    createAction,
    updateAction,
    getOffboarding,
    saveReport,
    deliverReport,
    reset,
  };
}
