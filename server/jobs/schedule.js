// 정기 실행 — 일정 정의와 회차 계산, 회차 선점(hr_cron_runs). 설계: docs/jobs-design.md 3절
// 시각은 한국 시간이다. 일정 정의는 여기(코드)에 두고 DB 에는 실행 기록만 둔다.
// 같은 회차는 id('<name>@<slot>')가 같아 한 번만 돈다 (워커가 둘이어도, 손으로 다시 돌려도).
import { ApiError } from '../overviewService.js';
import { J } from './store.js';

/** every: N분마다 · at: 매일 그 시각 · weekdays: 평일만 */
export const SCHEDULE = [
  { name: 'outbox.dispatch', every: 1, label: '쌓인 알림 보내기' },
  { name: 'jobs.reap', every: 5, label: '멈춘 작업 되돌리기' },
  { name: 'one-on-one.sync', at: '06:00', label: '면담 기록 동기화 · 분석' },
  { name: 'onboarding.remind', at: '09:00', weekdays: true, label: '진행이 느린 입사자 리마인드' },
  { name: 'onboarding.due', at: '09:00', weekdays: true, label: '기한 지난 온보딩 항목 알림' },
  {
    name: 'probation.deadline',
    at: '09:00',
    weekdays: true,
    label: '수습 종료 전 평가 미응답 알림',
  },
  { name: 'recruiting.stale', at: '09:00', weekdays: true, label: '리더 판단이 밀린 지원자 알림' },
  { name: 'one-on-one.overdue', at: '09:00', weekdays: true, label: '기한 지난 후속 조치 알림' },
];

const KST = 9 * 3600_000;
const STALE_AFTER = 12 * 3600_000; // 매일 도는 일정은 12시간 넘게 지난 회차를 뒤늦게 돌리지 않는다
const pad = (n) => String(n).padStart(2, '0');

/** UTC 시각 → 한국 시간의 각 자리 (요일 포함) */
const kst = (d) => {
  const k = new Date(d.getTime() + KST);
  return {
    y: k.getUTCFullYear(),
    mo: k.getUTCMonth(),
    d: k.getUTCDate(),
    h: k.getUTCHours(),
    mi: k.getUTCMinutes(),
    dow: k.getUTCDay(),
  };
};
const fromKst = (y, mo, d, h, mi) => new Date(Date.UTC(y, mo, d, h, mi) - KST);
const slotText = (d) => {
  const k = kst(d);
  return `${k.y}-${pad(k.mo + 1)}-${pad(k.d)}T${pad(k.h)}:${pad(k.mi)}+09:00`;
};

/**
 * 지금 시점에 돌아야 하는 가장 최근 회차. 없으면 null.
 * 꺼져 있던 동안 놓친 회차가 여러 개여도 가장 최근 것 하나만 돌려준다.
 * @returns {{ slot: string, at: Date } | null}
 */
export function dueSlot(def, now = new Date()) {
  if (def.every) {
    const ms = def.every * 60_000;
    const at = new Date(Math.floor(now.getTime() / ms) * ms);
    return { slot: slotText(at), at };
  }
  const [h, mi] = def.at.split(':').map(Number);
  const k = kst(now);
  for (let back = 0; back < 7; back += 1) {
    const at = fromKst(k.y, k.mo, k.d - back, h, mi);
    if (at > now) continue;
    const dow = kst(at).dow;
    if (def.weekdays && (dow === 0 || dow === 6)) continue;
    return now.getTime() - at.getTime() > STALE_AFTER ? null : { slot: slotText(at), at };
  }
  return null;
}

/** 다음 회차 시각 */
export function nextSlot(def, now = new Date()) {
  if (def.every) {
    const ms = def.every * 60_000;
    return slotText(new Date((Math.floor(now.getTime() / ms) + 1) * ms));
  }
  const [h, mi] = def.at.split(':').map(Number);
  const k = kst(now);
  for (let ahead = 0; ahead < 8; ahead += 1) {
    const at = fromKst(k.y, k.mo, k.d + ahead, h, mi);
    if (at <= now) continue;
    const dow = kst(at).dow;
    if (def.weekdays && (dow === 0 || dow === 6)) continue;
    return slotText(at);
  }
  return null;
}

/**
 * @param {{ db: object, tasks: Record<string, () => Promise<object>>, now?: () => Date }} deps
 *   tasks: 일정 이름 → 그 회차에 할 일. 처리 건수 같은 요약을 돌려준다
 */
export function createCron({ db, tasks, now = () => new Date(), log = console }) {
  const def = (name) => SCHEDULE.find((d) => d.name === name);
  const toRun = (r) => ({
    id: r.id,
    name: r.name,
    slot: r.slot,
    status: r.status,
    summary: r.summary ?? null,
    startedAt: r.started_at,
    finishedAt: r.finished_at ?? null,
  });

  /** 회차를 선점하고 돌린다. 이미 돈 회차면 null */
  async function runSlot(name, slot) {
    const id = `${name}@${slot}`;
    const row = {
      id,
      name,
      slot,
      status: 'running',
      summary: null,
      started_at: now().toISOString(),
      finished_at: null,
    };
    if (!(await db.putNew(J.cron, row))) return null;
    let patch;
    try {
      const summary = (await tasks[name]()) ?? {};
      patch = { status: 'succeeded', summary };
    } catch (e) {
      log.warn(`[cron] ${name} 실패: ${e.message}`);
      patch = { status: 'failed', summary: { error: String(e.message).slice(0, 300) } };
    }
    const done = { ...row, ...patch, finished_at: now().toISOString() };
    await db.put(J.cron, [done]);
    return toRun(done);
  }

  /** 지금 돌아야 하는 회차를 모두 돌린다 (1분마다 부른다). 돌린 회차 목록 */
  async function tick() {
    const ran = [];
    for (const d of SCHEDULE) {
      if (!tasks[d.name]) continue;
      const due = dueSlot(d, now());
      if (!due) continue;
      const run = await runSlot(d.name, due.slot);
      if (run) {
        ran.push(run);
        if (!d.every) log.log(`[cron] ${d.name} ${run.status} ${JSON.stringify(run.summary)}`);
      }
    }
    return ran;
  }

  /** 지금 한 번 돌린다 (시연 · 확인용). 같은 분에 다시 부르면 409 */
  async function runNow(name) {
    if (!def(name) || !tasks[name])
      throw new ApiError(404, 'not_found', `없는 일정입니다: ${name}`);
    const run = await runSlot(name, `manual-${slotText(now())}`);
    if (!run)
      throw new ApiError(409, 'conflict', '같은 분에 이미 돌렸습니다. 1분 뒤에 다시 시도하세요');
    return run;
  }

  async function status() {
    const rows = (await db.all(J.cron, 'select=*&order=started_at.desc&limit=500')).sort((a, b) =>
      String(b.started_at).localeCompare(String(a.started_at)),
    );
    return SCHEDULE.map((d) => {
      const last = rows.find((r) => r.name === d.name);
      return {
        name: d.name,
        label: d.label,
        schedule: d.every ? `${d.every}분마다` : `${d.weekdays ? '평일' : '매일'} ${d.at}`,
        ready: Boolean(tasks[d.name]),
        lastRun: last ? toRun(last) : null,
        nextSlot: nextSlot(d, now()),
      };
    });
  }

  return { tick, runNow, status };
}
