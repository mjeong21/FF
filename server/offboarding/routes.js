import { Router } from 'express';
import { z } from 'zod';
import { CATEGORIES } from './categories.js';
import { getInterviewSummary, listRecords } from './repository.js';
import { aggregate } from './aggregate.js';
import { getActiveRun, getProvider, getRun, startRun } from './agent.js';
import { load, newId, update } from './store.js';

/**
 * 오프보딩 API
 * 1~4 단계: POST /agent/runs (에이전트)
 * 5 단계 (HR 검토): PUT /report/review
 * 6 단계 (리더 전달 · 후속 기록): POST /report/deliver, PATCH /tasks/:id
 *
 * ※ 지금은 역할을 요청 본문의 by 로만 받는다. 실제 운영 시 로그인 사용자 권한으로 검사해야 한다.
 */
export const router = Router();

const TASK_STATUS = ['전달됨', '진행 중', '조치 완료', '보류'];

router.get('/', async (_req, res) => {
  let s = await load();
  // 서버 재시작으로 끊긴 실행은 실패로 정리
  if (s.lastRun?.status === 'running' && !getRun(s.lastRun.id)) {
    s = await update((st) => {
      st.lastRun = {
        ...st.lastRun,
        status: 'failed',
        finishedAt: new Date().toISOString(),
        error: '서버가 다시 시작되어 분석이 중단되었습니다. 다시 실행해 주세요.',
      };
    });
  }
  const records = await listRecords();
  res.json({
    categories: CATEGORIES,
    records: records.map((r) => ({
      ...r,
      analysis: s.analyses[r.id]
        ? {
            primaryCategory: s.analyses[r.id].primaryCategory,
            categories: s.analyses[r.id].categories,
            statedReason: s.analyses[r.id].statedReason,
          }
        : null,
    })),
    aggregates: aggregate(records, s.analyses),
    report: s.report,
    tasks: s.tasks,
    lastRun: s.lastRun,
    agent: agentInfo(),
  });
});

router.get('/records/:id', async (req, res) => {
  const s = await load();
  const record = (await listRecords()).find((r) => r.id === req.params.id);
  if (!record) return res.status(404).json({ message: '기록을 찾을 수 없습니다.' });
  res.json({
    record,
    summary: await getInterviewSummary(record.id),
    analysis: s.analyses[record.id] ?? null,
  });
});

/* ── 1~4: 에이전트 실행 ── */

function agentInfo() {
  const p = getProvider();
  return { provider: p.label, model: p.model, keyName: p.keyName, available: p.hasCredentials() };
}

router.post('/agent/runs', async (_req, res) => {
  const info = agentInfo();
  if (!info.available) {
    return res.status(503).json({
      message: `${info.provider} API 키가 없습니다. 프로젝트 루트 .env 에 ${info.keyName} 를 넣고 서버를 다시 시작해 주세요.`,
    });
  }
  const active = getActiveRun();
  if (active) return res.status(409).json({ message: '이미 분석이 진행 중입니다.', run: active });
  const run = await startRun();
  res.status(202).json(run);
});

router.get('/agent/runs/:id', (req, res) => {
  const run = getRun(req.params.id);
  if (!run) return res.status(404).json({ message: '실행 기록이 없습니다 (서버가 재시작되었을 수 있습니다).' });
  res.json(run);
});

/* ── 5: HR 검토 ── */

const reviewSchema = z.object({
  summary: z.string().trim().min(1, '요약을 입력해 주세요.'),
  recommendations: z
    .array(
      z.object({
        id: z.string(),
        title: z.string().trim().min(1),
        description: z.string().trim().min(1),
        targetDivision: z.string().trim().min(1),
        owner: z.string().trim().min(1, '담당자를 입력해 주세요.'),
        due: z.string().regex(/^\d{4}-\d{2}-\d{2}$|^$/, '기한은 YYYY-MM-DD 형식입니다.'),
        include: z.boolean(),
      }),
    )
    .min(1),
});

router.put('/report/review', async (req, res) => {
  const parsed = reviewSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
  const s = await load();
  if (!s.report) return res.status(404).json({ message: '검토할 보고서가 없습니다.' });
  if (s.report.status === 'DELIVERED') {
    return res.status(409).json({ message: '이미 리더에게 전달된 보고서입니다.' });
  }
  const next = await update((st) => {
    st.report.hr = { ...parsed.data, reviewedAt: new Date().toISOString() };
    st.report.status = 'HR_REVIEWED';
  });
  res.json(next.report);
});

/* ── 6: 리더 전달 · 후속 기록 ── */

router.post('/report/deliver', async (_req, res) => {
  const s = await load();
  if (!s.report) return res.status(404).json({ message: '전달할 보고서가 없습니다.' });
  if (s.report.status !== 'HR_REVIEWED') {
    return res.status(409).json({ message: 'HR 검토를 먼저 저장해 주세요.' });
  }
  const selected = s.report.hr.recommendations.filter((r) => r.include);
  if (!selected.length) return res.status(400).json({ message: '전달할 개선 과제를 하나 이상 선택해 주세요.' });
  if (selected.some((r) => !r.due)) {
    return res.status(400).json({ message: '전달할 과제마다 기한을 정해 주세요.' });
  }
  const now = new Date().toISOString();
  const next = await update((st) => {
    st.tasks.push(
      ...selected.map((r) => ({
        id: newId('task'),
        reportId: st.report.id,
        recommendationId: r.id,
        title: r.title,
        description: r.description,
        targetDivision: r.targetDivision,
        owner: r.owner,
        due: r.due,
        status: '전달됨',
        history: [{ at: now, by: 'HR 담당자', status: '전달됨', note: '조직 개선 보고서와 함께 전달' }],
      })),
    );
    st.report.status = 'DELIVERED';
    st.report.deliveredAt = now;
  });
  res.json({ report: next.report, tasks: next.tasks });
});

const followUpSchema = z.object({
  by: z.enum(['HR 담당자', '현업 리더']),
  status: z.enum(TASK_STATUS).optional(),
  note: z.string().trim().min(1, '후속 조치 내용을 입력해 주세요.'),
});

router.patch('/tasks/:id', async (req, res) => {
  const parsed = followUpSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ message: parsed.error.issues[0].message });
  const s = await load();
  const task = s.tasks.find((t) => t.id === req.params.id);
  if (!task) return res.status(404).json({ message: '과제를 찾을 수 없습니다.' });
  if (parsed.data.status && parsed.data.by !== '현업 리더') {
    return res.status(403).json({ message: '과제 상태는 담당 리더만 바꿀 수 있습니다.' });
  }
  const next = await update((st) => {
    const t = st.tasks.find((x) => x.id === req.params.id);
    if (parsed.data.status) t.status = parsed.data.status;
    t.history.push({
      at: new Date().toISOString(),
      by: parsed.data.by,
      status: parsed.data.status ?? null,
      note: parsed.data.note,
    });
  });
  res.json(next.tasks.find((t) => t.id === req.params.id));
});
