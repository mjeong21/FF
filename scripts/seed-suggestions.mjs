// 제시질문 내장 목록(server/data/onboardingSuggestions.json)을 Supabase 에 올린다. 같은 id 는 덮어쓴다.
//   npm run seed:suggestions            올리기
//   npm run seed:suggestions -- --dry   올릴 행만 출력
// 목록에서 뺀 질문은 Supabase 에서 지우지 않는다 (HR 이 직접 넣은 행을 보존). 숨기려면 active=false 로 바꾼다.
import { readFileSync } from 'node:fs';
import { selectAll, supabaseConfig, upsert } from '../server/supabase.js';

const TABLE = process.env.ONBOARDING_SUGGESTIONS_TABLE ?? 'onboarding_suggestions';
const rows = JSON.parse(
  readFileSync(new URL('../server/data/onboardingSuggestions.json', import.meta.url), 'utf8'),
).map((r) => ({ ...r, active: r.active ?? true, updated_at: new Date().toISOString() }));

if (process.argv.includes('--dry')) {
  console.table(
    rows.map(({ id, question, category, sort_order }) => ({ id, question, category, sort_order })),
  );
  process.exit(0);
}

const cfg = supabaseConfig();
if (!cfg.ready) {
  console.error(
    'SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 가 없습니다. .env.example 을 .env.local 로 복사해 채우세요.',
  );
  process.exit(1);
}
await upsert(cfg, TABLE, rows);
const now = await selectAll(cfg, TABLE, 'select=id&active=is.true');
console.log(`제시질문 ${rows.length}개를 올렸습니다. ${TABLE} 의 활성 행: ${now.length}개`);
