import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createQueue, MAX_ATTEMPTS } from '../server/jobs/queue.js';
import { createRunner, PermanentError } from '../server/jobs/runner.js';
import { createJobsDb } from '../server/jobs/store.js';

const quiet = { log() {}, warn() {} };
const make = (start = '2026-12-01T00:00:00Z') => {
  let t = new Date(start).getTime();
  const queue = createQueue(createJobsDb({}), { now: () => new Date(t) });
  return { queue, advance: (ms) => (t += ms) };
};

test('같은 대상의 같은 작업은 진행 중이면 하나만 생긴다', async () => {
  const { queue } = make();
  const a = await queue.enqueue({ type: 't', targetRef: 'x:1' });
  const b = await queue.enqueue({ type: 't', targetRef: 'x:1' });
  const c = await queue.enqueue({ type: 't', targetRef: 'x:2' });
  assert.equal(a.created, true);
  assert.equal(b.created, false);
  assert.equal(b.job.id, a.job.id);
  assert.equal(c.created, true);
});

test('한 작업은 한 번만 집힌다', async () => {
  const { queue } = make();
  await queue.enqueue({ type: 't', targetRef: 'x:1' });
  const [one, two] = await Promise.all([queue.claimNext(), queue.claimNext()]);
  assert.equal([one, two].filter(Boolean).length, 1);
  assert.equal((one ?? two).status, 'running');
  assert.equal((one ?? two).attempts, 1);
});

test('끝난 뒤에는 같은 대상에 다시 등록할 수 있다', async () => {
  const { queue } = make();
  const { job } = await queue.enqueue({ type: 't', targetRef: 'x:1' });
  await queue.claimNext();
  assert.equal((await queue.finish(job.id, { n: 1 }, { model: 'm' })).status, 'succeeded');
  assert.equal((await queue.enqueue({ type: 't', targetRef: 'x:1' })).created, true);
});

test('실패하면 기다렸다 다시 시도하고, 세 번째에 failed 가 된다', async () => {
  const { queue, advance } = make();
  const { job } = await queue.enqueue({ type: 't', targetRef: 'x:1' });
  for (let i = 1; i <= MAX_ATTEMPTS; i += 1) {
    const got = await queue.claimNext();
    assert.equal(got?.attempts, i);
    const after = await queue.fail(job.id, `오류 ${i}`);
    assert.equal(after.status, i < MAX_ATTEMPTS ? 'queued' : 'failed');
    assert.equal(await queue.claimNext(), null); // 아직 기다리는 중이거나 끝남
    advance(5 * 60_000);
  }
  assert.equal((await queue.get(job.id)).error, `오류 ${MAX_ATTEMPTS}`);
  assert.equal((await queue.retry(job.id)).status, 'queued');
});

test('permanent 실패는 재시도하지 않는다 · 대기 중인 작업만 취소된다', async () => {
  const { queue } = make();
  const { job } = await queue.enqueue({ type: 't', targetRef: 'x:1' });
  await queue.claimNext();
  await assert.rejects(queue.cancel(job.id), { status: 409 });
  assert.equal((await queue.fail(job.id, '없음', { permanent: true })).status, 'failed');
  const { job: second } = await queue.enqueue({ type: 't', targetRef: 'x:2' });
  assert.equal((await queue.cancel(second.id)).status, 'canceled');
  await assert.rejects(queue.get('job-none'), { status: 404 });
});

test('오래 멈춘 작업을 대기로 되돌린다', async () => {
  const { queue, advance } = make();
  const { job } = await queue.enqueue({ type: 't', targetRef: 'x:1' });
  await queue.claimNext();
  advance(5 * 60_000);
  assert.equal(await queue.reap(), 0);
  advance(6 * 60_000);
  assert.equal(await queue.reap(), 1);
  assert.equal((await queue.get(job.id)).status, 'queued');
});

test('처리기: 종류별 함수로 넘기고, 작업이 등록한 작업도 이어서 처리한다', async () => {
  const { queue } = make();
  const seen = [];
  const runner = createRunner({
    queue,
    log: quiet,
    handlers: {
      parent: async (job) => {
        seen.push(job.type);
        await queue.enqueue({ type: 'child', targetRef: 'c:1' });
        await queue.enqueue({ type: 'child', targetRef: 'c:2' });
        return { result: { ok: true }, model: 'm' };
      },
      child: async (job) => void seen.push(job.targetRef),
      gone: async () => {
        throw new PermanentError('대상이 없습니다');
      },
    },
  });
  const { job: p } = await queue.enqueue({ type: 'parent', targetRef: 'p:1' });
  const { job: g } = await queue.enqueue({ type: 'gone', targetRef: 'g:1' });
  const { job: u } = await queue.enqueue({ type: '모르는 종류', targetRef: 'u:1' });
  assert.equal(await runner.tick(), 5);
  assert.deepEqual(seen.sort(), ['c:1', 'c:2', 'parent']);
  assert.deepEqual((await queue.get(p.id)).result, { ok: true });
  assert.equal((await queue.get(g.id)).status, 'failed');
  assert.equal((await queue.get(g.id)).attempts, 1);
  assert.equal((await queue.get(u.id)).status, 'failed');
});
