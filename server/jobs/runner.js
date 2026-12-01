// 대기 중인 작업을 집어 종류별 처리 함수에 넘긴다. 워커(scripts/worker.mjs)와 API 프로세스가 같이 쓴다.
//   handlers: { '<type>': async (job) => ({ result, model? }) }
//   처리 함수가 던진 오류에 permanent = true 가 있으면 재시도하지 않는다 (대상이 없어졌거나 조건이 바뀐 경우).
const CONCURRENCY = 2; // 로컬 브리지가 CLI 를 감싼 것이라 더 늘려도 빨라지지 않는다

export class PermanentError extends Error {
  permanent = true;
}

export function createRunner({ queue, handlers, log = console }) {
  let active = 0;

  async function run(job) {
    const handler = handlers[job.type];
    try {
      if (!handler) throw new PermanentError(`처리할 수 없는 작업 종류입니다: ${job.type}`);
      const { result = null, model = null } = (await handler(job)) ?? {};
      await queue.finish(job.id, result, { model });
      log.log(`[jobs] ${job.id} ${job.type} 완료`);
    } catch (e) {
      const after = await queue.fail(job.id, e.message, { permanent: Boolean(e.permanent) });
      log.warn(`[jobs] ${job.id} ${job.type} 실패 (${after.status}): ${e.message}`);
    }
  }

  /**
   * 지금 처리할 수 있는 작업을 동시 실행 한도까지 집어, 더 없을 때까지 돈다. 처리한 수.
   * 도는 중에 다시 불러도 된다 (작업이 다른 작업을 등록했을 때) — 비어 있는 자리만큼만 더 돈다
   */
  async function tick() {
    let done = 0;
    const loop = async () => {
      active += 1;
      try {
        for (;;) {
          const job = await queue.claimNext();
          if (!job) return;
          await run(job);
          done += 1;
        }
      } finally {
        active -= 1;
      }
    };
    await Promise.all(Array.from({ length: Math.max(0, CONCURRENCY - active) }, loop));
    return done;
  }

  return { tick };
}
