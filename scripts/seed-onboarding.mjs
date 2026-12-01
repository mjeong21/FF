// 온보딩 체크리스트를 데이터팩의 56항목으로 바꾼다. 설계: docs/jobs-design.md 8절
//   npm run seed:onboarding -- --datapack [폴더]        데이터팩 56항목 + 채다온의 진행 기록을 넣는다
//   npm run seed:onboarding -- --datapack [폴더] --dry  넣을 내용만 출력
// 먼저 docs/supabase-onboarding.sql 의 7절(온보딩 열 추가)을 실행해야 한다.
// **기존 체크리스트 항목과 입사자들의 체크 기록을 지우고 다시 넣는다.** 입사자 · 질문 · 질문 기록은 지우지 않는다.
// 예시 입사자는 진행 기록이 없어 지금의 완료 비율만 56항목에 맞춰 옮긴다.
import { buildDatapackSeed, DEFAULT_DATAPACK_DIR } from '../server/data/onboardingDatapack.js';
import { T } from '../server/onboardingDb.js';
import { remove, selectAll, supabaseConfig, upsert } from '../server/supabase.js';

const args = process.argv.slice(2);
const at = args.indexOf('--datapack');
if (at < 0) {
  console.error('사용법: npm run seed:onboarding -- --datapack [폴더] [--dry]');
  process.exit(1);
}
const dir =
  args[at + 1] && !args[at + 1].startsWith('--')
    ? args[at + 1]
    : (process.env.ONBOARDING_DATAPACK_DIR ?? DEFAULT_DATAPACK_DIR);
const dry = args.includes('--dry');

const cfg = supabaseConfig();
let hires = [];
let doneCount = {};
let oldTotal = 0;
if (cfg.ready) {
  const [h, items, progress] = await Promise.all([
    selectAll(cfg, T.hires, 'select=*'),
    selectAll(cfg, T.items, 'select=id'),
    selectAll(cfg, T.progress, 'select=hire_id,done'),
  ]);
  hires = h;
  oldTotal = items.length;
  for (const p of progress) if (p.done) doneCount[p.hire_id] = (doneCount[p.hire_id] ?? 0) + 1;
}

const seed = buildDatapackSeed(dir, { hires, doneCount, oldTotal });
if (!seed) {
  console.error(`데이터팩 파일을 찾지 못했습니다: ${dir}`);
  process.exit(1);
}
const mine = seed.progress.filter((p) => p.hire_id === seed.hireId);
const chief = seed.hires[0];
console.log(
  `  항목 ${seed.items.length}개 · 입사자 ${seed.hires.length}명 · 진행 기록 ${seed.progress.length}행`,
);
console.log(
  `  ${chief.name}(${chief.id}): 입사 ${chief.start_date} · 합격 확정 ${chief.confirmed_at} · 완료 ${mine.filter((p) => p.done).length}/${mine.length}`,
);
console.log(
  `  기한을 계산하지 못하는 기준일 ${seed.unresolved.length}개 (예시 입사자는 이 항목의 기한이 비어 있다):`,
);
for (const u of seed.unresolved) console.log(`    ${u.id}  ${u.dueRule}`);
if (dry) process.exit(0);

if (!cfg.ready) {
  console.error('SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 가 없습니다 (.env.local)');
  process.exit(1);
}
// 열이 있는지 먼저 확인한다 (SQL 7절). 없으면 아무것도 지우지 않고 멈춘다
try {
  await selectAll(cfg, T.items, 'select=id,owner,due_rule&limit=1');
  await selectAll(cfg, T.progress, 'select=id,due_date,done_by&limit=1');
  await selectAll(cfg, T.hires, 'select=id,confirmed_at&limit=1');
} catch (e) {
  console.error(
    `온보딩 테이블에 새 열이 없습니다. docs/supabase-onboarding.sql 을 다시 실행하세요.\n  ${e.message}`,
  );
  process.exit(1);
}
await upsert(cfg, T.hires, seed.hires);
// 항목을 지우면 체크 기록도 함께 지워진다 (on delete cascade)
await remove(cfg, T.items, 'id=not.is.null');
await upsert(cfg, T.items, seed.items);
await upsert(cfg, T.progress, seed.progress);
console.log(
  `넣었습니다. 입사자 화면을 ${chief.name}으로 보려면 .env.local 에 ONBOARDING_HIRE_ID=${chief.id} 를 넣고 npm run dev 를 다시 띄우세요.`,
);
