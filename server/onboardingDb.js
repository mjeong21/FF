// 온보딩 HR 화면의 저장소. Supabase 테이블을 쓰고, 설정이 없거나 테이블을 읽지 못하면 메모리(예시 데이터)로 동작한다.
// 테이블이 작아(수십~수백 행) 통째로 읽고 서버에서 묶는다. 쓰기는 id 기준 upsert 하나만 쓴다.
import { buildSeed } from './data/onboardingSeed.js';
import { selectAll, supabaseConfig, upsert } from './supabase.js';

export const T = {
  hires: 'onboarding_hires',
  items: 'onboarding_checklist_items',
  progress: 'onboarding_checklist_progress',
  questions: 'onboarding_questions',
  log: 'onboarding_chat_log',
};
const PROBE_EVERY = 30_000;

export function createDb(env = process.env) {
  const cfg = supabaseConfig(env);
  let mode = null; // 'supabase' | 'memory'
  let reason = cfg.ready ? null : 'SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 가 없습니다';
  let probedAt = 0;
  let mem = null;

  let inflight = null;
  /** 동시에 여러 요청이 와도 저장소 확인은 한 번만 한다 */
  const ensure = () => (inflight ??= probe().finally(() => (inflight = null)));

  async function probe() {
    if (mode === 'supabase') return;
    if (cfg.ready && Date.now() - probedAt > PROBE_EVERY) {
      probedAt = Date.now();
      try {
        const [hires] = await Promise.all(
          Object.values(T).map((t) => selectAll(cfg, t, 'select=id&limit=1', { timeout: 5000 })),
        );
        if (!hires.length) {
          // 처음 한 번: 예시 입사자 · 체크리스트를 넣는다
          const seed = buildSeed();
          await upsert(cfg, T.hires, seed.hires);
          await upsert(cfg, T.items, seed.items);
          await upsert(cfg, T.progress, seed.progress);
          console.log('[onboarding] Supabase 에 예시 입사자 · 체크리스트를 넣었습니다');
        }
        mode = 'supabase';
        reason = null;
        return;
      } catch (e) {
        reason = e.message;
        console.warn(
          `[onboarding] HR 화면 테이블을 Supabase 에서 읽지 못해 메모리로 동작합니다 (docs/supabase-onboarding.sql 실행 여부 확인): ${e.message}`,
        );
      }
    }
    if (!mem) {
      const seed = buildSeed();
      mem = {
        [T.hires]: seed.hires,
        [T.items]: seed.items,
        [T.progress]: seed.progress,
        [T.questions]: [],
        [T.log]: [],
      };
    }
    mode = 'memory';
  }

  return {
    /** 지금 쓰는 저장소: { store: 'supabase' | 'memory', reason? } */
    async info() {
      await ensure();
      return { store: mode, ...(reason ? { reason } : {}) };
    },
    async all(table, query = 'select=*') {
      await ensure();
      if (mode === 'supabase') return selectAll(cfg, table, query);
      return mem[table].map((r) => ({ ...r }));
    },
    /** id 가 같으면 덮어쓴다. 행마다 열이 같아야 한다 */
    async put(table, rows) {
      await ensure();
      if (mode === 'supabase') return upsert(cfg, table, rows);
      for (const row of rows) {
        const i = mem[table].findIndex((r) => r.id === row.id);
        if (i >= 0) mem[table][i] = { ...mem[table][i], ...row };
        else mem[table].push({ ...row });
      }
    },
  };
}
