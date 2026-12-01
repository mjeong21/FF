// 작은 테이블 묶음의 저장소. Supabase 를 쓰고, 설정이 없거나 테이블을 읽지 못하면 메모리(예시 데이터)로 동작한다.
// 테이블이 작아(수십~수백 행) 통째로 읽고 서버에서 묶는다. 쓰기는 id 기준 upsert, 지우기는 전체 비우기만 있다.
//   createStore(env, { name, tables: [...], seed: () => ({ <table>: rows }), seedWhenEmpty: <table> })
//   seedWhenEmpty 테이블이 비어 있으면 처음 한 번 seed() 를 넣는다. 30초마다 Supabase 를 다시 확인한다.
//   seed 는 없어도 된다(빈 테이블로 시작). claim · putNew 는 여러 프로세스가 같은 행을 다툴 때 쓴다.
import { insertNew, remove, selectAll, supabaseConfig, update, upsert } from './supabase.js';

const PROBE_EVERY = 30_000;

export function createStore(env, { name, tables, seed = () => ({}), seedWhenEmpty }) {
  const cfg = supabaseConfig(env);
  let mode = null; // 'supabase' | 'memory'
  let reason = cfg.ready ? null : 'SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 가 없습니다';
  let probedAt = 0;
  let mem = null;

  const writeSeed = async () => {
    const data = seed();
    for (const t of tables) if (data[t]?.length) await upsert(cfg, t, data[t]);
  };

  let inflight = null;
  /** 동시에 여러 요청이 와도 저장소 확인은 한 번만 한다 */
  const ensure = () => (inflight ??= probe().finally(() => (inflight = null)));

  async function probe() {
    if (mode === 'supabase') return;
    if (cfg.ready && Date.now() - probedAt > PROBE_EVERY) {
      probedAt = Date.now();
      try {
        const heads = await Promise.all(
          tables.map((t) => selectAll(cfg, t, 'select=id&limit=1', { timeout: 5000 })),
        );
        if (seedWhenEmpty && !heads[tables.indexOf(seedWhenEmpty)].length) {
          await writeSeed();
          console.log(`[${name}] Supabase 에 예시 데이터를 넣었습니다`);
        }
        mode = 'supabase';
        reason = null;
        return;
      } catch (e) {
        reason = e.message;
        console.warn(
          `[${name}] Supabase 테이블을 읽지 못해 메모리로 동작합니다 (docs/supabase-onboarding.sql 실행 여부 확인): ${e.message}`,
        );
      }
    }
    if (!mem) {
      const data = seed();
      mem = Object.fromEntries(tables.map((t) => [t, data[t] ?? []]));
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
      if (!rows.length) return;
      if (mode === 'supabase') return upsert(cfg, table, rows);
      for (const row of rows) {
        const i = mem[table].findIndex((r) => r.id === row.id);
        if (i >= 0) mem[table][i] = { ...mem[table][i], ...row };
        else mem[table].push({ ...row });
      }
    },
    /**
     * 조건부 수정: id 가 같고 where 의 값이 모두 같은 행만 patch 한다. 고친 행 또는 null.
     * 둘이 동시에 불러도 한쪽만 행을 받는다 (작업 집기)
     */
    async claim(table, id, where, patch) {
      await ensure();
      if (mode === 'supabase') {
        const filter = [['id', id], ...Object.entries(where)]
          .map(([k, v]) => `${k}=eq.${encodeURIComponent(v)}`)
          .join('&');
        return (await update(cfg, table, filter, patch))[0] ?? null;
      }
      const row = mem[table].find((r) => r.id === id);
      if (!row || Object.entries(where).some(([k, v]) => row[k] !== v)) return null;
      Object.assign(row, patch);
      return { ...row };
    },
    /** 같은 id 가 없을 때만 넣는다. 넣었으면 그 행, 이미 있으면 null */
    async putNew(table, row) {
      await ensure();
      if (mode === 'supabase') return insertNew(cfg, table, row);
      if (mem[table].some((r) => r.id === row.id)) return null;
      mem[table].push({ ...row });
      return { ...row };
    },
    /** id 로 한 행을 지운다 */
    async del(table, id) {
      await ensure();
      if (mode === 'supabase') return remove(cfg, table, `id=eq.${encodeURIComponent(id)}`);
      mem[table] = mem[table].filter((r) => r.id !== id);
    },
    /** 테이블을 모두 비우고 예시 데이터를 다시 넣는다 (데모 초기화) */
    async reset() {
      await ensure();
      if (mode === 'supabase') {
        for (const t of tables) await remove(cfg, t, 'id=not.is.null');
        await writeSeed();
      } else {
        const data = seed();
        mem = Object.fromEntries(tables.map((t) => [t, data[t] ?? []]));
      }
      return { store: mode };
    },
  };
}
