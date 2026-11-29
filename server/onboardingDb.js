// 온보딩 HR 화면의 저장소 (server/db.js). 입사자 테이블이 비어 있으면 예시 입사자 · 체크리스트를 넣는다.
import { buildSeed } from './data/onboardingSeed.js';
import { createStore } from './db.js';

export const T = {
  hires: 'onboarding_hires',
  items: 'onboarding_checklist_items',
  progress: 'onboarding_checklist_progress',
  questions: 'onboarding_questions',
  log: 'onboarding_chat_log',
};

export function createDb(env = process.env) {
  return createStore(env, {
    name: 'onboarding',
    tables: [T.hires, T.items, T.progress, T.questions, T.log],
    seedWhenEmpty: T.hires,
    seed: () => {
      const s = buildSeed();
      return { [T.hires]: s.hires, [T.items]: s.items, [T.progress]: s.progress };
    },
  });
}
