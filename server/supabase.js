// Supabase(Postgres) REST(PostgREST) 직접 호출 — SDK 의존성 없음. 서버(Node)에서만 쓴다.
//   SUPABASE_URL                 https://<project>.supabase.co
//   SUPABASE_SERVICE_ROLE_KEY    서버 전용 키 (sb_secret_… 또는 예전 service_role). 브라우저 번들에 넣지 않는다 (VITE_ 접두사 금지)
// 테이블 SQL: docs/supabase-onboarding.sql

export function supabaseConfig(env = process.env) {
  const url = (env.SUPABASE_URL ?? '').replace(/\/$/, '');
  const key = env.SUPABASE_SERVICE_ROLE_KEY ?? env.SUPABASE_KEY ?? '';
  return { url, key, ready: Boolean(url && key) };
}

const headers = (key, extra = {}) => ({
  apikey: key,
  authorization: `Bearer ${key}`,
  'content-type': 'application/json',
  ...extra,
});

async function check(r) {
  if (!r.ok) throw new Error(`Supabase ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return r;
}

/** GET /rest/v1/<table>?<query> — 1000행씩 끝까지 읽는다 */
export async function selectAll({ url, key }, table, query, { timeout = 8000 } = {}) {
  const out = [];
  const PAGE = 1000;
  for (let from = 0; ; from += PAGE) {
    const r = await check(
      await fetch(`${url}/rest/v1/${table}?${query}`, {
        headers: headers(key, { range: `${from}-${from + PAGE - 1}`, 'range-unit': 'items' }),
        signal: AbortSignal.timeout(timeout),
      }),
    );
    const rows = await r.json();
    out.push(...rows);
    if (rows.length < PAGE) return out;
  }
}

/** 같은 키가 있으면 덮어쓴다 (upsert) */
export async function upsert({ url, key }, table, rows, { onConflict = 'id', batch = 100 } = {}) {
  for (let i = 0; i < rows.length; i += batch) {
    await check(
      await fetch(`${url}/rest/v1/${table}?on_conflict=${onConflict}`, {
        method: 'POST',
        headers: headers(key, { prefer: 'resolution=merge-duplicates,return=minimal' }),
        body: JSON.stringify(rows.slice(i, i + batch)),
        signal: AbortSignal.timeout(30000),
      }),
    );
  }
}

/** DELETE /rest/v1/<table>?<filter> */
export async function remove({ url, key }, table, filter) {
  await check(
    await fetch(`${url}/rest/v1/${table}?${filter}`, {
      method: 'DELETE',
      headers: headers(key, { prefer: 'return=minimal' }),
      signal: AbortSignal.timeout(15000),
    }),
  );
}

/** PATCH /rest/v1/<table>?<filter> — 조건에 맞는 행만 고치고, 고친 행을 돌려준다 (조건부 수정: 작업 집기 등) */
export async function update({ url, key }, table, filter, patch) {
  const r = await check(
    await fetch(`${url}/rest/v1/${table}?${filter}`, {
      method: 'PATCH',
      headers: headers(key, { prefer: 'return=representation' }),
      body: JSON.stringify(patch),
      signal: AbortSignal.timeout(15000),
    }),
  );
  return r.json();
}

/** 같은 id 가 없을 때만 넣는다. 넣었으면 그 행을, 이미 있으면 null 을 돌려준다 */
export async function insertNew({ url, key }, table, row) {
  const r = await check(
    await fetch(`${url}/rest/v1/${table}?on_conflict=id`, {
      method: 'POST',
      headers: headers(key, { prefer: 'resolution=ignore-duplicates,return=representation' }),
      body: JSON.stringify([row]),
      signal: AbortSignal.timeout(15000),
    }),
  );
  return (await r.json())[0] ?? null;
}
