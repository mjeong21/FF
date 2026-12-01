// 작업 큐 (hr_jobs). 설계: docs/jobs-design.md 2절
//   queued → running → succeeded | failed | canceled
// 오래 걸리는 일(Claude 호출 등)을 등록해 두고 워커(scripts/worker.mjs)나 API 프로세스가 집어서 처리한다.
// 집기는 조건부 수정(status 가 queued 인 행만 running 으로)이라 처리기가 둘이어도 한 번만 집힌다.
import { randomUUID } from 'node:crypto';
import { ApiError } from '../overviewService.js';
import { J } from './store.js';

export const MAX_ATTEMPTS = 3;
const RETRY_AFTER = [30_000, 120_000]; // 1번째 · 2번째 실패 뒤 기다리는 시간
const STUCK_AFTER = 10 * 60_000;
const ACTIVE = ['queued', 'running'];

const toJob = (r) => ({
  id: r.id,
  type: r.type,
  status: r.status,
  targetRef: r.target_ref ?? null,
  payload: r.payload ?? {},
  result: r.result ?? null,
  error: r.error ?? null,
  attempts: r.attempts ?? 0,
  runAfter: r.run_after ?? null,
  requestedBy: r.requested_by ?? null,
  model: r.model ?? null,
  createdAt: r.created_at,
  startedAt: r.started_at ?? null,
  finishedAt: r.finished_at ?? null,
});

export function createQueue(db, { now = () => new Date() } = {}) {
  const iso = () => now().toISOString();
  const rows = async () => db.all(J.jobs, 'select=*&order=created_at.desc&limit=500');
  let onEnqueued = null;

  async function getRow(id) {
    const row = (await db.all(J.jobs, `select=*&id=eq.${encodeURIComponent(id)}`)).find(
      (r) => r.id === id,
    );
    if (!row) throw new ApiError(404, 'not_found', `작업이 없습니다: ${id}`);
    return row;
  }

  /**
   * 작업을 등록한다. 같은 종류·같은 대상의 작업이 진행 중이면 새로 만들지 않고 그 작업을 돌려준다.
   * @returns {Promise<{ job: object, created: boolean }>}
   */
  async function enqueue({ type, targetRef = null, payload = {}, requestedBy = null }) {
    const dedupe = `${type}:${targetRef ?? '-'}`;
    const active = (await rows()).find((r) => r.dedupe_key === dedupe && ACTIVE.includes(r.status));
    if (active) return { job: toJob(active), created: false };
    const row = {
      id: `job-${randomUUID().slice(0, 8)}`,
      type,
      status: 'queued',
      target_ref: targetRef,
      dedupe_key: dedupe,
      payload,
      result: null,
      error: null,
      attempts: 0,
      run_after: iso(),
      requested_by: requestedBy,
      model: null,
      created_at: iso(),
      started_at: null,
      finished_at: null,
    };
    try {
      await db.put(J.jobs, [row]);
    } catch (e) {
      // 동시에 둘이 등록해 유일 색인에 걸린 경우: 먼저 들어간 작업을 돌려준다
      const again = (await rows()).find(
        (r) => r.dedupe_key === dedupe && ACTIVE.includes(r.status),
      );
      if (!again) throw e;
      return { job: toJob(again), created: false };
    }
    onEnqueued?.(toJob(row));
    return { job: toJob(row), created: true };
  }

  /** 지금 처리할 수 있는 작업 하나를 집는다. 없으면 null */
  async function claimNext() {
    const t = now().getTime();
    const ready = (await rows())
      .filter((r) => r.status === 'queued' && Date.parse(r.run_after ?? 0) <= t)
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    for (const r of ready) {
      const got = await db.claim(
        J.jobs,
        r.id,
        { status: 'queued' },
        { status: 'running', started_at: iso(), attempts: (r.attempts ?? 0) + 1 },
      );
      if (got) return toJob(got);
    }
    return null;
  }

  const finish = async (id, result = null, { model = null } = {}) =>
    toJob(
      (await db.claim(
        J.jobs,
        id,
        { status: 'running' },
        { status: 'succeeded', result, error: null, model, finished_at: iso() },
      )) ?? (await getRow(id)),
    );

  /** 실패 처리. 시도가 남았으면 잠시 뒤 다시 대기로, 아니면 failed. permanent 면 바로 failed */
  async function fail(id, message, { permanent = false } = {}) {
    const row = await getRow(id);
    const error = String(message ?? '알 수 없는 오류').slice(0, 500);
    const retry = !permanent && row.attempts < MAX_ATTEMPTS;
    const patch = retry
      ? {
          status: 'queued',
          error,
          run_after: new Date(
            now().getTime() + (RETRY_AFTER[row.attempts - 1] ?? RETRY_AFTER.at(-1)),
          ).toISOString(),
        }
      : { status: 'failed', error, finished_at: iso() };
    return toJob((await db.claim(J.jobs, id, { status: 'running' }, patch)) ?? row);
  }

  async function cancel(id) {
    const got = await db.claim(
      J.jobs,
      id,
      { status: 'queued' },
      { status: 'canceled', finished_at: iso() },
    );
    if (got) return toJob(got);
    const row = await getRow(id);
    throw new ApiError(
      409,
      'conflict',
      `대기 중인 작업만 취소할 수 있습니다 (지금: ${row.status})`,
    );
  }

  async function retry(id) {
    const got = await db.claim(
      J.jobs,
      id,
      { status: 'failed' },
      { status: 'queued', attempts: 0, error: null, run_after: iso(), finished_at: null },
    );
    if (!got) {
      const row = await getRow(id);
      throw new ApiError(
        409,
        'conflict',
        `실패한 작업만 다시 시도할 수 있습니다 (지금: ${row.status})`,
      );
    }
    onEnqueued?.(toJob(got));
    return toJob(got);
  }

  /** 오래 running 으로 멈춘 작업을 대기로 되돌린다. 되돌린 수 */
  async function reap() {
    const t = now().getTime();
    let n = 0;
    for (const r of await rows()) {
      if (r.status !== 'running' || t - Date.parse(r.started_at ?? 0) < STUCK_AFTER) continue;
      const patch =
        r.attempts >= MAX_ATTEMPTS
          ? { status: 'failed', error: '처리 시간이 너무 길어 중단했습니다', finished_at: iso() }
          : { status: 'queued', run_after: iso() };
      if (await db.claim(J.jobs, r.id, { status: 'running' }, patch)) n += 1;
    }
    return n;
  }

  const get = async (id) => toJob(await getRow(id));

  async function list({ type, status, targetRef } = {}) {
    return (await rows())
      .filter(
        (r) =>
          (!type || r.type === type) &&
          (!status || r.status === status) &&
          (!targetRef || r.target_ref === targetRef),
      )
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 50)
      .map(toJob);
  }

  return {
    enqueue,
    claimNext,
    finish,
    fail,
    cancel,
    retry,
    reap,
    get,
    list,
    /** 작업이 등록될 때 부를 함수 (API 프로세스가 직접 처리해야 할 때 깨운다) */
    setOnEnqueued: (fn) => void (onEnqueued = fn),
  };
}
