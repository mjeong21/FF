// 프로젝트 루트의 설정 파일 로드 (Node 20.12+). 다른 모듈보다 먼저 import 되어야 한다 (index.js 첫 줄).
// .env.local 을 먼저 읽고 .env 를 읽는다 — 이미 있는 값은 덮어쓰지 않으므로 .env.local 이 우선이다 (Vite 와 같은 순서).
for (const file of ['.env.local', '.env']) {
  try {
    process.loadEnvFile(file);
  } catch {
    /* 파일 없음 — 환경 변수만 사용 */
  }
}
