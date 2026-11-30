// 채용 · 수습평가 · 원온원 · 오프보딩 화면의 예시 데이터(server/data/missions/)를 Supabase 에 넣는다.
//   npm run seed:missions              지원자 테이블이 비어 있을 때만 넣는다
//   npm run seed:missions -- --reset   네 화면의 기록을 모두 지우고 다시 넣는다
//   npm run seed:missions -- --dry     넣을 행 수만 출력
import { buildMissionSeed, createMissionService } from '../server/missionService.js';

const args = new Set(process.argv.slice(2));
const seed = buildMissionSeed();
if (args.has('--dry')) {
  for (const [t, rows] of Object.entries(seed)) console.log(`  ${t}: ${rows.length}행`);
  process.exit(0);
}
const svc = createMissionService();
if (args.has('--reset')) console.log(`초기화: 저장소 ${(await svc.reset()).store}`);
const [r, p, o, f] = await Promise.all([
  svc.getRecruiting(),
  svc.getProbation(),
  svc.getOneOnOne(),
  svc.getOffboarding(),
]);
if (r.store !== 'supabase')
  console.warn(`주의: Supabase 가 아니라 메모리입니다 — ${r.storeReason ?? ''}`);
console.log(
  `  채용: 공고 ${r.jobs.length} · 이력서 ${r.resumes.length} · 지원자 ${r.candidates.length}\n  수습평가: 대상자 ${p.targets.length}\n  원온원: 면담 ${o.records.length} · 후속 조치 ${o.actions.length}\n  오프보딩: 인터뷰 ${f.interviews.length} · 과제 ${f.tasks.length} · 보고서 ${f.report?.status}`,
);
