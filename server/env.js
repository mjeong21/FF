// 프로젝트 루트 .env 로드 (Node 20.12+). 다른 모듈보다 먼저 import 되어야 한다 (index.js 첫 줄).
try {
  process.loadEnvFile();
} catch {
  /* .env 없음 — 환경 변수만 사용 */
}
