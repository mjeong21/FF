// 온보딩 HR 화면의 저장소 (server/db.js). 입사자 테이블이 비어 있으면 예시 입사자 · 체크리스트를 넣는다.
import { buildDatapackSeed, DEFAULT_DATAPACK_DIR } from './data/onboardingDatapack.js';
import { buildSeed } from './data/onboardingSeed.js';
import { createStore } from './db.js';

export const T = {
  hires: 'onboarding_hires',
  items: 'onboarding_checklist_items',
  progress: 'onboarding_checklist_progress',
  questions: 'onboarding_questions',
  log: 'onboarding_chat_log',
};

/**
 * ONBOARDING_CHECKLIST=datapack 이면 빈 저장소에 데이터팩의 56항목과 채다온의 기록을 넣는다 (폴더가 없으면 예시 데이터).
 * 이미 예시 데이터가 들어 있는 Supabase 는 npm run seed:onboarding -- --datapack 으로 바꾼다
 */
function seedRows(env) {
  const s = buildSeed();
  const doneCount = {};
  for (const p of s.progress) if (p.done) doneCount[p.hire_id] = (doneCount[p.hire_id] ?? 0) + 1;
  const pack =
    env.ONBOARDING_CHECKLIST === 'datapack'
      ? buildDatapackSeed(env.ONBOARDING_DATAPACK_DIR ?? DEFAULT_DATAPACK_DIR, {
          hires: s.hires,
          doneCount,
          oldTotal: s.items.length,
        })
      : null;
  const use = pack ?? s;
  return { [T.hires]: use.hires, [T.items]: use.items, [T.progress]: use.progress };
}

export function createDb(env = process.env) {
  return createStore(env, {
    name: 'onboarding',
    tables: [T.hires, T.items, T.progress, T.questions, T.log],
    seedWhenEmpty: T.hires,
    seed: () => seedRows(env),
  });
}
