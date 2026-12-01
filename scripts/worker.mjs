// 작업 처리기 — 대기 중인 작업(hr_jobs)을 처리하고 정해진 시각의 일을 돌린다. 설계: docs/jobs-design.md 2 · 3절
//   npm run worker             계속 돈다 (작업은 2초마다, 일정은 1분마다 확인)
//   npm run job -- <이름>      일정 하나를 지금 한 번 돌리고 끝낸다 (예: npm run job -- onboarding.remind)
//   npm run job                대기 중인 작업만 한 번 처리하고 끝낸다
//   npm run job -- crypto.rotate   이력서 암호문을 지금 키로 다시 쓴다 (키 교체)
// 로컬(127.0.0.1)에서만 돈다. 꺼져 있으면 화면은 그대로 동작하고, 작업은 API 프로세스가 직접 처리한다.
import { createServices } from '../server/compose.js';

const args = process.argv.slice(2);
const once = args.includes('--once');
const name = args.find((a) => !a.startsWith('--')) ?? null;

const services = createServices(process.env, { worker: true });
const { runner, jobsDb } = services;

const info = await jobsDb.info();
if (info.store !== 'supabase')
  console.warn(
    `주의: 작업 저장소가 Supabase 가 아니라 메모리입니다 — ${info.reason ?? ''}\n` +
      '      이 상태에서는 웹 앱이 등록한 작업이 보이지 않습니다. docs/supabase-onboarding.sql 을 실행하세요.',
  );

if (once) {
  if (name === 'crypto.rotate') {
    // 키 교체: 옛 키(AES_256_ENCRYPTION_KEY_PREV)로 만든 암호문을 지금 키로 다시 쓴다
    console.log(JSON.stringify(await services.missions.rotateResumeKeys()));
  } else if (name) {
    console.log(JSON.stringify(await services.cron.runNow(name), null, 2));
    await services.outbox.dispatch();
  }
  console.log(`작업 ${await runner.tick()}건 처리`);
  process.exit(0);
}

console.log(`[worker] 시작 (저장소: ${info.store}, pid ${process.pid})`);
let stopping = false;
const stop = () => {
  stopping = true;
  console.log('[worker] 끝냅니다');
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);

let lastMinute = 0;
while (!stopping) {
  try {
    if (Date.now() - lastMinute >= 60_000) {
      lastMinute = Date.now();
      await services.beat();
      await services.cron.tick();
    }
    await runner.tick();
  } catch (e) {
    console.warn(`[worker] ${e.message}`);
  }
  await new Promise((r) => setTimeout(r, 2000));
}
process.exit(0);
