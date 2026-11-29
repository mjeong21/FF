// Overview 데모 데이터(업무 항목 128건)를 오늘 날짜 기준으로 넣는다.
//   npm run seed:overview              테이블이 비어 있을 때만 넣는다
//   npm run seed:overview -- --reset   모두 지우고 다시 넣는다 (지표를 14 · 7 · 128 · 92% 로 되돌린다)
//   npm run seed:overview -- --dry     넣을 데이터의 집계만 출력
// 지표는 날짜에 따라 달라지므로(기한 · 최근 7일 · 최근 30일) 시연 당일에 --reset 으로 다시 맞춘다.
import { buildOverviewSeed } from '../server/data/overviewSeed.js';
import { createOverviewService } from '../server/overviewService.js';

const args = new Set(process.argv.slice(2));
if (args.has('--dry')) {
  const items = buildOverviewSeed();
  const count = (f) => items.filter(f).length;
  console.log(
    `업무 항목 ${items.length}건 · HR 검토 대기 ${count((i) => i.stage === 'hr_review')} · 리더 판단 대기 ${count((i) => i.stage === 'leader_decision')} · 완료 ${count((i) => i.stage === 'done')}`,
  );
  process.exit(0);
}

const svc = createOverviewService();
if (args.has('--reset')) {
  const r = await svc.reset();
  console.log(`초기화: ${r.count}건을 다시 넣었습니다 (저장소 ${r.store})`);
}
const o = await svc.getOverview(); // 비어 있으면 이때 자동으로 채워진다
if (o.store !== 'supabase')
  console.warn(`주의: Supabase 가 아니라 메모리에서 계산했습니다 — ${o.storeReason ?? ''}`);
for (const k of o.kpis) console.log(`  ${k.label}: ${k.value}${k.unit}  (${k.description})`);
