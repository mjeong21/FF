# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 이 저장소

HR AI Workspace — 코드프레소 HR 에이전트 과제(FDE 기업 과제 1)의 **React 프런트엔드**. 원격은 `https://github.com/mjeong21/FF.git`, 팀 공용 저장소다.

- 이 작업 폴더의 브랜치는 `feature/onboarding-agent`이고 **담당 범위는 온보딩 메뉴**(`src/features/onboarding/`, `src/stores/onboardingStore.js`)와 서버 측 코드(`server/`)다. 채용·수습평가·원온원·오프보딩 화면과 공용 컴포넌트(`components/ui`, `components/shell`)는 다른 팀원(프런트 담당 김혜정) 영역이므로, 온보딩에 꼭 필요한 경우가 아니면 고치지 않는다.
- **가장 중요한 구현 대상은 온보딩 AI 챗봇**이다(아래 «온보딩 챗봇» 참고).
- 문서·UI 문구·커밋 메시지는 한국어. 커밋은 `feat(onboarding): …`, `docs: …` 형식.
- [SPEC.md](SPEC.md)가 화면·컴포넌트·디자인 토큰의 **단일 기준**이다. UI를 만들거나 고치기 전에 해당 절을 읽고, 화면 구조·규칙이 바뀌면 SPEC.md도 같이 고친다(기존 커밋들이 그렇게 해 왔다).

## 명령

```bash
npm install
npm run dev        # Vite 개발 서버 http://localhost:19070 (고정 포트). /api/* 는 서버 미들웨어가 응답한다
npm run build
npm run preview
npx prettier --write <파일>   # Tailwind 클래스 정렬 포함 (.prettierrc)
npm run seed:suggestions      # 제시질문 내장 목록 → Supabase (-- --dry 로 미리 보기)
npm run index:onboarding      # 데이터팩 규정 → 문단 → BGE-M3 임베딩 → Supabase (-- --dry / -- --full)
npm run eval:onboarding       # 챗봇 평가 질문 세트 (-- --llm 이면 LiteLLM 포함)
npm run seed:overview         # Overview 데모 데이터 (-- --reset 모두 지우고 다시 / -- --dry)
npm run seed:missions         # 채용·수습평가·원온원·오프보딩 예시 데이터 (-- --reset / -- --dry)
npm run seed:onboarding       # 온보딩 체크리스트를 데이터팩 56항목으로 (-- --datapack [폴더] / -- --dry). 기존 체크 기록을 지운다
npm run worker                # 작업 처리기: 정기 실행(cron) + 대기 중인 작업
npm run job -- <이름>         # 정기 실행 하나를 지금 한 번 (예: onboarding.remind)
npm test                      # node --test tests/ (한 파일만: node --test tests/queue.test.mjs)
```

- `VITE_USE_MOCKS=false npm run dev` — MSW를 끄고 실제 `/api/*`로 요청을 보낸다.
- **테스트는 서버 측만 있다.** `tests/*.test.mjs`를 Node 내장 러너로 돌린다(의존성 없음). `services.test.mjs`는 Supabase·LiteLLM 없이 메모리 저장소와 가짜 LLM으로 부품을 조립해 돌린다. 화면 테스트(Vitest/RTL)는 SPEC에 계획만 있고 설치돼 있지 않다.
- `npm run lint`는 스크립트만 있고 ESLint가 설치·설정돼 있지 않아 실패한다.
- SPEC은 Node 20.12 호환으로 Vite 6 / React Router 7 / MSW 2에 버전을 고정했다고 적는다. 의존성 메이저 버전을 올리지 않는다.

## 구조 (큰 그림)

스택: Vite 6 · React 19 (JSX, **TypeScript 없음**) · Tailwind v4 · React Router v7 · TanStack Query v5 · Zustand · MSW 2. import 별칭 `@/` → `src/`.

**데이터 흐름.** 모든 화면이 실제 서버 코드와 DB를 쓴다 — `/api/*`는 MSW가 아니라 Vite 서버 미들웨어(`server/api.js`)가 응답하고 Supabase에 저장한다(MSW 핸들러 목록은 비어 있다). API 전체는 [docs/api-design.md](docs/api-design.md).

**오프보딩 화면은 예외다.** 김혜정 님의 별도 API 서버(`server/index.js` + `server/offboarding/`, Express, 포트 8787, `npm run dev:server` 또는 `npm run dev:all`)가 `/api/offboarding/*`에 응답하고 Vite가 proxy로 넘긴다(`vite.config.js`). 이 서버는 `.env.local`을 먼저, `.env`를 그다음에 읽고(`server/env.js`), 결과를 `server/.data/`의 JSON 파일에 저장하며, AI 제공자 기본값이 OpenAI다(`AI_PROVIDER`). `server/api.js`는 `/api/offboarding`을 더 이상 받지 않으므로 `missionService`의 오프보딩 함수는 Overview 업무 항목 연결에만 남아 있다. 공용 `sendJson`의 인자 순서는 `(method, url, body)`다.

**수습평가 화면**(김정석 님, `src/features/probation/`)은 `GET /api/probation`으로 예시 대상자를 읽고, 데이터팩 사례 4건은 화면 코드(`companyCases.js`)에 들어 있다. 진행 기록은 `storage.js` → `GET /api/probation/reviews`·`PUT /api/probation/reviews/<id>` → Supabase `probation_reviews`(SQL 8절, 기록 한 건을 jsonb로 통째로)에 저장한다. AI는 `llm.js`의 `providers.server` → `POST /api/probation/llm` → **OpenAI**(`server/probationReviews.js`, 키 `OPENAI_API_KEY`, 모델 `OPENAI_MODEL`)이고, 결과 검증은 화면이 한다(테스트 `node --test src/features/probation/llm.test.js`). 서버의 예전 수습평가 쓰기 API와 `probation.criteria` 작업은 남아 있지만 이 화면이 부르지 않는다.

**채용·수습평가·원온원·오프보딩**은 `server/missionService.js` 하나가 맡는다(테이블은 SQL 5절, 예시 데이터는 `server/data/missions/`). 열 이름은 API 필드를 snake_case로 바꾼 것이라 `TABLES` 표에 필드를 추가하고 SQL에 열을 추가하면 된다. 화면은 받은 데이터를 `useState` 초깃값으로 쓰므로 조회 훅이 캐시 없이 매번 새로 읽고(`src/lib/api.js`의 `fresh`), 쓰기는 `sendJson`으로 보낸 뒤 서버가 돌려준 기록으로 상태를 바꾼다. 지원자·수습 대상자·오프보딩 보고서의 검토 단계가 바뀌면 `source_ref`가 같은 Overview 업무 항목의 단계도 바뀐다(`overviewService.syncLinked`). «AI 분석 실행»·«질문 재생성»·«Notion 재동기화»는 작업을 등록하고 바로 답한다(아래).

**AI 작업 · 알림 · 정기 실행**([docs/jobs-design.md](docs/jobs-design.md)). 부품은 `server/compose.js`가 조립하고 웹 앱(`server/api.js`)과 워커(`scripts/worker.mjs`)가 같은 조립을 쓴다.
- **작업**(`server/jobs/queue.js`·`runner.js`, 테이블 `hr_jobs`): Claude 호출처럼 오래 걸리는 일. 종류별 처리는 `server/jobs/handlers/`에 프롬프트·출력 검증과 함께 있고, 결과는 `missionService`의 `apply*` 함수로만 쓴다. **작업은 초안만 쓰고 검토 단계(`status`·`confirmed`)를 바꾸지 않는다.** 워커가 없으면 웹 앱이 등록 직후 직접 처리한다(집기가 조건부 수정이라 겹쳐도 한 번만 돈다).
- **알림**(`server/outbox.js`, `hr_outbox`): 쌓기만 하고 `log` 어댑터가 기록만 한다. 본문에 평가·면담 내용을 넣지 않는다.
- **정기 실행**(`server/jobs/schedule.js`의 `SCHEDULE` + `cron/tasks.js`, `hr_cron_runs`): 한국 시간, 회차 id가 같아 한 번만 돈다. Supabase `pg_cron`은 로컬 LiteLLM에 닿지 못해 쓰지 않는다.
- **이력서 본문**(`server/masking.js`·`server/crypto.js`, `recruiting_resume_bodies`): 가린 본문만 AI에 들어가고, 원문은 AES-256-GCM 암호문으로만 저장한다(키 `AES_256_ENCRYPTION_KEY`, 없으면 저장을 거절). «가림 확인»을 거친 이력서만 분석한다. 키와 평문 개인정보를 로그·응답·작업 `payload`에 쓰지 않는다.
- **역할 확인**(`server/roles.js`): `x-hr-role` 헤더가 있으면 확인하고 없으면 통과한다(화면이 아직 보내지 않는다). 로그인이 없어 보안이 아니다.
- **새 테이블은 화면 기록과 다른 저장소(`server/jobs/store.js`)로 묶는다.** `createStore`는 묶인 테이블 하나라도 못 읽으면 통째로 메모리로 돌고 `missionService`의 `toRow`는 표의 모든 필드를 upsert에 실으므로, 기존 테이블에 열을 더하면 SQL을 실행하지 않은 환경에서 지금 동작하는 저장이 깨진다. 새 값은 새 테이블에 둔다.
- 채용·수습평가·원온원·오프보딩 화면은 고치지 않았다. 기존 응답 필드를 지우거나 뜻을 바꾸지 말고 새 필드만 더한다. 화면 쪽 할 일은 jobs-design.md 9절.

**Overview는 저장된 숫자가 아니라 집계다.** `hr_work_items`(AI 초안을 사람이 검토·판단하는 일 한 건 = 한 행, 단계 `hr_review` → `leader_decision` → `done`)를 `server/overviewService.js`가 매번 세어 지표 4개·미션 카드·오늘의 대기 목록을 만든다. 단계는 `POST /api/work-items/<id>/transition`으로만 바꾼다(`completed_at`을 함께 맞춰야 완료율이 맞는다). 온보딩의 미답변 질문은 생길 때 업무 항목으로 등록되고 답이 등록되면 완료된다(`server/api.js`의 훅, id `wi-q-<질문 id>`). 지표 카드는 `/work-items?view=…`(`WorkItemsPage.jsx`)로 이어지고, 그 목록은 `listItems({ view })`가 지표와 같은 함수(`aiRecentOf`·`weeklyOf`)로 만들어 건수가 항상 일치한다. 데모 데이터 128건은 테이블이 비면 자동으로 들어가고, 지표가 날짜를 따라 움직이므로 `npm run seed:overview -- --reset`으로 다시 맞춘다.

**라우트 `handle`이 헤더를 만든다.** `src/app/router.jsx`의 각 라우트 `handle`(`title`, `description`, `privacy`, `back`, `scope`, `roleScope`)을 `AppShell`이 읽어 `Header`에 넘긴다. 페이지 안에 타이틀 영역을 따로 만들지 않는다.

**역할 상태는 둘이고 서로 독립이다** (`stores/uiStore.js`, `lib/constants.js`의 `ROLE_SCOPES`).
- `role` (`hr` | `leader`) — 채용·수습평가·오프보딩. `handle.roleScope: 'work'`
- `onboardingRole` (`hr` | `newhire`) — 온보딩 메인만. `handle.roleScope: 'onboarding'`
- roleScope가 없는 라우트는 헤더의 역할 칩이 숨는다. 온보딩 하위 화면 3개는 HR 전용이라 칩 대신 `scope: 'HR 담당자 전용'`만 둔다.

**온보딩은 화면 4개가 Zustand 스토어 하나를 공유하고, 기준 데이터는 서버(DB)다.**
- `/onboarding`(입사자 화면: 챗봇 + 체크리스트, HR이면 미리보기 + HR 카드), `/onboarding/questions`·`/progress`·`/faq`(HR 전용).
- 모든 온보딩 페이지는 `OnboardingBoundary`로 감싼다. 화면에 들어올 때마다 `GET /api/onboarding`을 다시 읽어 `onboardingStore.hydrate()`로 덮어쓴다. 대화(`messages`)만 브라우저 세션에 남는다. `hrOnly`이면 신규 입사자 역할에 잠금 화면을 보여 준다.
- 스토어 액션(`ask`·`toggleCheck`·`registerAnswer`·`remind`)은 모두 서버를 부른다. 업무 로직은 `server/onboardingService.js`에 있다.
- 순환: 질문 → 서버가 답하거나, 답하지 못하면 `onboarding_questions`에 미답변 질문 생성 → HR이 답 등록(반영 범위 전체) → 그 답이 규정 색인(`onboarding_kb_chunks`, file = `HR 등록 답변`)에 들어가 다음 질문부터 도우미가 답한다. 모든 질문은 `onboarding_chat_log`에 남고, «자주 묻는 질문 순위»는 이 기록을 근거 문단(답한 질문)·문장(넘긴 질문)별로 묶어 센다.
- 현재 입사자는 로그인 없이 고정이다: `ONBOARDING_HIRE_ID`, 없으면 `H-01`(`server/data/onboardingSeed.js`의 `CURRENT_HIRE_ID`).
- 체크리스트 항목에 담당(`owner`)이 있으면(데이터팩 56항목을 넣은 경우) **입사자가 직접 하거나 함께 하는 항목만** 입사자 화면의 `checklist`와 진행률의 기준이 된다(`isSelfItem`). 화면이 `checklist`와 `checklistTotal`을 같은 기준으로 계산하기 때문이다. 전체 기준은 `checklistAll`·`hires[].all`.
- `computeHires`는 새 배열을 반환하므로 Zustand selector로 쓰지 말고 컴포넌트에서 `useMemo`로 호출한다.

**UI 규칙 중 어기기 쉬운 것** (전체는 SPEC §4·§7·§8·§13).
- 색·폰트·반경은 `src/index.css` 토큰만 쓴다. 임의 HEX, Tailwind 기본 팔레트(`bg-blue-500`), 그라데이션, blur, `shadow-sm` 초과 그림자, 접미사 없는 `rounded` 금지. 타이포는 `type-*` 유틸리티만(`cn.js`에 그룹 등록돼 있음).
- AI가 만든 내용과 사람이 검토한 내용은 항상 시각적으로 나눈다. AI 산출물은 `ai` 톤 컨테이너 + 배지 + 근거/출처 + 고지 문구(`AiDraftPanel`, 챗봇 말풍선은 같은 시각 언어), 사람 영역은 흰 카드(`HumanReviewPanel`). 한 카드에 섞지 않는다.
- 날짜 `YYYY.MM.DD`(`lib/format.js`), 숫자는 `tabular-nums`, 버튼 라벨은 구체적 동사형.

## 저장소 밖 참고 자료 (`../`, 로컬에만 있음 · 읽기 전용)

이 코드는 아래 세 폴더를 근거로 만들어졌다. git에는 없고 이 PC의 상위 폴더에만 있다. 수정하지 않는다.

| 폴더 | 내용 | 먼저 볼 파일 |
|---|---|---|
| `../01.HR_에이전트_프로젝트-요구사항및인터뷰내용/` | 팀 가설, 기능 목록(필수/선택), 설계 원칙, 화면 설계(pptx) | `HR에이전트_프로젝트_정리.md` |
| `../02.인터뷰후요청자료-FF_HR과제_데이터팩_20261125/` | **가장 중요.** 고객이 준 가명·가공 자료 74개(md·csv). 기준 날짜 2026-11-23 | `00_읽는_순서.md` → `00_공통/01_기준표.md` |
| `../03.UI_UX/` | Stitch 기반 와이어프레임 HTML과 디자인 시스템 원문. SPEC.md의 출처 | `mission_02._onboarding/code.html`, `hr_ai_workspace_design_system.md` |

`../code/`는 같은 과제의 이전 시도(Claude Code 스킬 방식)다. 그 `CLAUDE.md`와 `docs/03_설계.md`에 온보딩 채팅 설계 결정이 적혀 있어 참고가 된다.

### 온보딩 데이터팩 (`../02.…/02_온보딩/`)

| 파일 | 챗봇·화면에서의 쓰임 |
|---|---|
| `10_사내규정_감명본/01~07` | **챗봇 지식베이스 본문**(근태·휴가·맞춤휴가/휴직/단축근로·급여·복리후생·사무실 출근/업무 루틴·보안 교육). `00_목록.md`에 파일별 노션 위치·최종 수정일 |
| `10_사내규정_감명본/08_개정이력.md` | 4절: 2026-12-01 시행 예정 변경(휴게시간 폐지, 반반차 방식). 6절: **문서끼리 어긋난 곳**(자기개발비 연 1회 ↔ 상·하반기, 화면 잠금 5분 ↔ 10분 등) |
| `09_신규입사자_안내자료.md`, `06_입사_안내메일.md` | 입사자가 실제로 보는 안내 페이지·메일. 지식베이스 후보 |
| `02_온보딩_체크리스트_양식.md/.csv` | 체크리스트 원본. **56항목(ON-01~ON-56)**, 단계·담당·기한 규칙 포함 |
| `03_온보딩_체크리스트_예시_채다온.md/.csv` | 가상 입사자 채다온(E-15, 2026-09-01 입사, 영업본부/교육운영팀)의 진행 기록 |
| `01_노션DB_구조.md` | 온보딩 노션 DB 5개와 입사자별 온보딩 페이지의 속성·상태값 |

처음 들어가는 입사자 6명(«이수진» 등)과 체크리스트 20항목(`server/data/onboardingSeed.js`)은 **데이터팩과 무관한 예시**다. `npm run seed:onboarding -- --datapack`으로 데이터팩의 56항목과 채다온의 진행 기록으로 바꿀 수 있다(`server/data/onboardingDatapack.js`). 미답변 질문·질문 순위·챗봇 답은 예시가 아니라 실제 기록과 규정 색인에서 나온다.

## 온보딩 챗봇 (이 브랜치의 핵심 작업)

화면은 `OnboardingPage.jsx`의 `HelperChat`, 상태는 `onboardingStore`. 메시지 형태 `{ from: 'user' | 'ai' | 'escalated' | 'error', text, source, chunkIds, notice, mode, questionId }`와 escalate → HR 답 등록 → 지식베이스 반영 순환은 나머지 3개 화면이 의존하므로 유지한다.

### 서버 측 코드와 Supabase (구현됨)

브라우저에 키를 내보내지 않으려고 서버 측 코드를 `server/`에 두고 **Vite dev·preview 서버의 미들웨어**로 붙였다(`vite.config.js` → `server/api.js`). `vite build` 산출물에는 들어가지 않으므로 정적 호스팅에서는 동작하지 않는다(로컬 실행 전용). 챗봇의 검색·LLM 호출도 같은 자리에 추가한다.

- 설정은 `.env.local`(커밋 안 함, 양식은 `.env.example`). `SUPABASE_URL`·`SUPABASE_SERVICE_ROLE_KEY`는 **`VITE_` 접두사 없이** 둔다.
- Supabase는 SDK 없이 REST(PostgREST)로 직접 부른다(`server/supabase.js`). 테이블·권한·벡터 검색 함수는 `docs/supabase-onboarding.sql`을 SQL Editor에서 한 번 실행해 만든다. RLS를 켜고 정책을 두지 않아 서버 키로만 접근된다.
- **HR 화면 테이블**(SQL 3절): `onboarding_hires`·`onboarding_checklist_items`·`onboarding_checklist_progress`·`onboarding_questions`·`onboarding_chat_log`. 저장소 계층은 `server/db.js`(`createStore`, 온보딩은 `server/onboardingDb.js`가 감쌈) — 테이블을 통째로 읽고 id 기준 upsert만 쓴다. 입사자 테이블이 비어 있으면 처음 읽을 때 예시 데이터를 넣는다. **Supabase 설정이 없거나 테이블을 못 읽으면 메모리(예시 데이터)로 동작**하고 30초마다 다시 확인한다(`GET /api/onboarding`의 `store`·`storeReason`으로 확인). 메모리 내용은 서버가 다시 뜨면 사라진다.
- «미완료자 리마인드»는 메신저 연동이 없어 `reminded_at` 기록만 한다. «독려 필요»는 입사 5일차 이후 완료율 50% 미만(`onboardingService.js` 상수).
- **제시질문** `onboarding_suggestions`: `GET /api/onboarding/suggestions`가 `active` 행을 `sort_order` 순으로 읽는다(60초 캐시). 설정이 없거나 실패하면 `server/data/onboardingSuggestions.json`으로 대신 응답하고 응답의 `store`가 `seed`가 된다. 화면(`HelperChat`)은 이미 물어본 질문을 빼고 최대 10개를 보여 준다.
- **규정 색인** `onboarding_kb_chunks`: `scripts/index-onboarding.mjs`가 규정 8개 파일을 `##`·`###` 단위로 나누고(45문단) BGE-M3(1024차원, 길이 1 정규화)로 임베딩해 올린다. `content_hash`가 같은 문단은 다시 임베딩하지 않는다. `notes`에 «문서끼리 어긋남»·«시행 예정 변경» 표시가 들어간다. 사본은 `tmp/onboarding-index.json`.
- **답변** `POST /api/onboarding/ask { message, history }` → `server/onboardingChat.js`. 검색은 `server/onboardingKb.js`: BM25(한글 2글자) + BGE-M3 벡터를 RRF로 합치고, 임베딩 서버가 2.5초 안에 답하지 않으면 BM25만 쓴다.
  - **답할지 넘길지는 규칙이 정한다**(유사도·BM25 기준은 `onboardingChat.js` 상단 상수). 근거가 약하면 `kind: 'none'` → 화면이 HR 미답변 질문으로 넘긴다.
  - **이어지는 질문**: 질문만으로 근거가 약하면 앞 질문과 합쳐 다시 찾고, 앞 답변의 근거 문단(`chunkIds`)을 이어 쓴다. 단 질문의 주제어 절반 이상이 그 문단에 있어야 한다(주제가 바뀐 질문을 앞 주제로 답하지 않게).
  - **문장은 LiteLLM**이 쓴다(문단에 없으면 `NO_ANSWER`를 내게 해 한 번 더 거른다). 게이트웨이가 없으면 규정 원문을 그대로 인용한다(`mode: 'quote'`). 모델은 `ONBOARDING_LLM_MODEL`, 없으면 `/v1/models`에서 mock이 아닌 첫 모델.
  - «문서끼리 어긋남» 문단을 쓴 답은 답과 함께 HR 확인으로도 넘긴다(`escalate: true`).
- 기준을 바꾸면 `npm run eval:onboarding`(질문 31개, 규칙 판단만)과 `-- --llm`(게이트웨이 포함)으로 확인한다.
- **스트리밍**: 화면은 `stream: true`로 묻고 SSE(`found` → `delta`… → `result`)를 받는다. `found`에서 진행 문구가 바뀌고, `delta`를 말풍선에 이어 붙이다가, 마지막 `result`로 말풍선을 통째로 바꾼다(넘긴 질문이면 쓰던 글을 버린다). 서버는 `NO_ANSWER`와 끝의 `SOURCES:` 줄이 화면에 새지 않게 걸러서 보낸다(`visible()`). 브리지·LiteLLM 모두 스트리밍을 그대로 전달한다.
- 화면 쪽: 답변 말풍선은 정리된 답과 함께 «규정 원문 보기» 버튼을 두고, 누르면 근거 문단 원문(`sources[].text`)을 Dialog로 보여 준다. `ai` 메시지는 `chunkIds`를 들고 있어 다음 질문의 history로 간다. HR이 등록한 답도 서버 색인에서 검색되므로 화면에는 별도 지식베이스가 없다.

### 로컬 서비스 (`services/`)

임베딩 서버와 LiteLLM 게이트웨이는 이 저장소의 `services/`에서 띄운다. 다른 프로젝트가 쓰는 19080·19090과 겹치지 않게 포트를 따로 잡았다.

| 서비스 | 실행 | 주소 | API |
|---|---|---|---|
| 임베딩 (BGE-M3, llama.cpp) | `npm run embed` · 확인 `npm run embed:test` | `http://127.0.0.1:19050` | OpenAI 호환 `POST /v1/embeddings`, `{ model: 'bge-m3', input: [...] }` |
| LiteLLM 게이트웨이 | `npm run litellm` | `http://127.0.0.1:19060` | OpenAI 호환 `POST /v1/chat/completions` |
| Claude 로컬 브리지 | `npm run claude-local` | `http://127.0.0.1:19065` | OpenAI 호환 `POST /v1/chat/completions` (스트리밍 없음). 로그인된 Claude Code CLI(`claude -p`)를 감싼다 |

- 임베딩: Homebrew `llama-server`가 필요하고, 모델 파일 `services/embedding/models/bge-m3-Q8_0.gguf`(약 605MB)는 git에 넣지 않는다(이 PC에서는 `~/Develop/bge-m3/models/`의 파일로 심볼릭 링크). 받는 방법은 `serve.sh`가 안내한다. `--pooling cls`를 바꾸면 색인해 둔 벡터와 맞지 않는다.
- LiteLLM: 처음 실행할 때 `services/litellm/.venv`를 만들고 설치한다. 모델 이름은 `services/litellm/config.yaml`에 있다: `hr-onboarding`(기본)·`hr-onboarding-haiku`는 **로컬 브리지(:19065)로 연결돼 API 키가 필요 없고**, `hr-onboarding-api`는 `.env.local`의 `ANTHROPIC_API_KEY`로 직접 호출, `hr-mock`은 요금 없이 경로만 확인한다.
- 호출 경로는 앱 → LiteLLM(:19060) → 브리지(:19065) → `claude -p` → Anthropic. 브리지가 «로컬»인 것은 CLI뿐이고 추론은 로그인된 계정으로 Anthropic에서 한다. 답 하나에 3~5초가 걸린다. 브리지는 CLI를 임시 폴더에서 도구 없이 실행해 이 저장소의 CLAUDE.md나 설정을 읽지 않는다.
- 셋을 띄우는 순서는 상관없지만 답변 문장이 나오려면 `claude-local`과 `litellm`이 둘 다 떠 있어야 한다.
- 앱의 주소 기본값은 `ONBOARDING_EMBED_URL`·`ONBOARDING_LITELLM_URL`로 바꾼다. 브라우저가 아니라 `server/` 미들웨어에서만 부른다.
- 둘 다 꺼져 있어도 화면은 동작한다: 임베딩이 없으면 키워드 검색만(답할 수 있는 질문도 HR로 넘기는 일이 늘어난다), LiteLLM이 없으면 원문 인용.

### 챗봇이 지켜야 할 것 (고객 제약)

출처는 `HR에이전트_프로젝트_정리.md` 4절, 데이터팩 `00_공통/05_AI_사용_보안_가이드.md`, `00_공통/06_연동범위와_접근권한.md`.

1. **자료에 없으면 답을 만들지 않고 HR 담당자에게 넘긴다.** 검색 결과가 약하면 escalate 경로로 보낸다.
2. **모든 답에 출처(파일·절)를 붙인다.** 규정 문구·날짜·금액은 지식베이스 값만 쓰고 LLM이 지어내지 않게 한다.
3. **문서끼리 어긋난 주제**(`08_개정이력.md` 6절)는 한쪽으로 단정하지 않고 «문서끼리 다름»으로 표시해 HR에 넘긴다. **시행일이 걸린 변경**(4절, 2026-12-01)은 전·후를 함께 보여 준다.
4. **LLM은 Claude만 승인돼 있다.** (예외: 오프보딩 에이전트와 수습평가는 팀 결정으로 OpenAI를 쓴다 — 2026-12-01. 온보딩·채용·원온원은 Claude 그대로다.) LiteLLM 뒤의 실제 모델은 `anthropic/*`만 쓴다. 임베딩은 로컬 BGE-M3라 허용 범위이고, 외부 임베딩 API는 쓰지 않는다.
5. **AI 입력에 넣지 않는 것:** 연봉·처우, 주민번호·연락처·주소, API 키. 이름은 번호(`구성원-07`)로 바꾼다. 규정·체크리스트 양식·안내 자료는 개인정보가 없어 그대로 넣어도 된다.
6. **로컬(127.0.0.1) 실행만.** 외부 웹 배포는 고객사 승인이 필요하므로 배포를 전제로 한 설정을 기본값으로 만들지 않는다.
7. 판정은 사람이 한다 — 챗봇을 포함한 모든 AI 결과는 초안·안내이고, 화면에서 AI 산출물로 구분돼 보여야 한다.
