# 데이터 입력 API 설계

> 기준: 2026-11-29 · 읽는 사람: 팀원(프런트·기획), 이후 이 저장소를 고치는 사람
> 범위: 화면에서 데이터를 넣고 바꾸는 API 전체. 구현은 `server/`에 있고, 이 문서와 코드가 다르면 코드가 기준이다.

## 1. 분석 — 어떤 화면이 어떤 데이터를 넣는가

| 화면 | 사람이 넣는 데이터 | 시스템이 넣는 데이터 | 저장 위치 | 상태 |
|---|---|---|---|---|
| Overview | 업무 항목 등록·수정·단계 전환·삭제 | 온보딩 미답변 질문에서 자동 등록 | `hr_work_items` | **구현** |
| 온보딩 › 도우미 | 질문 | 질문 기록, 넘긴 질문 | `onboarding_chat_log`, `onboarding_questions` | **구현** |
| 온보딩 › 체크리스트 | 체크 | — | `onboarding_checklist_progress` | **구현** |
| 온보딩 › 답 등록 | HR 공식 답변, 출처, 반영 범위 | 답을 규정 색인에 추가 | `onboarding_questions`, `onboarding_kb_chunks` | **구현** |
| 온보딩 › 진행률 | 리마인드 기록 | — | `onboarding_hires.reminded_at` | **구현** |
| 채용·수습평가·원온원·오프보딩 | 검토 의견, 판단, 기준 확정 등 | AI 초안 | (없음 — 화면 로컬 상태) | 미연결. 5절의 연결 방법 참고 |

Overview의 지표 4개(HR 검토 대기, 리더 판단 대기, AI 처리, 주간 완료율)는 지금까지 고정된 숫자였다. 이를 실제 데이터로 만들려면 «AI가 만든 초안을 사람이 검토·판단하는 일 한 건»을 한 행으로 쌓는 곳이 필요하다. 그것이 **업무 항목(`hr_work_items`)** 이고, 지표는 저장하지 않고 이 테이블을 그때그때 세어 낸다.

## 2. 공통 규칙

| 항목 | 규칙 |
|---|---|
| 주소 | `http://localhost:19070/api/...` — Vite 개발·프리뷰 서버의 미들웨어(`server/api.js`). 로컬 실행 전용 |
| 형식 | 요청·응답 모두 JSON(`content-type: application/json`). 도우미 스트리밍만 SSE |
| 인증 | 없음. 로그인 기능이 없고 127.0.0.1에서만 쓴다. 외부에 여는 순간 인증이 먼저 필요하다 |
| 키 | Supabase 키는 서버 측에서만 쓴다. 브라우저 요청에는 어떤 키도 실리지 않는다 |
| 날짜 | 날짜는 `YYYY-MM-DD`, 시각은 ISO 8601(UTC) |
| 저장소 | Supabase. 설정이 없거나 테이블을 읽지 못하면 메모리(예시 데이터)로 동작하고 응답의 `store`가 `memory`가 된다 |

오류 응답은 모두 같은 모양이다.

```json
{ "error": { "code": "invalid_input", "message": "입력값을 확인하세요", "fields": { "dueDate": "YYYY-MM-DD 형식의 날짜여야 합니다" } } }
```

| 상태 | `code` | 언제 |
|---|---|---|
| 400 | `invalid_json` | 본문이 JSON 객체가 아님 |
| 400 | `invalid_input` | 값이 규칙에 맞지 않음. `fields`에 칸별 이유 |
| 400 | `confirm_required` | 초기화 요청에 확인 값이 없음 |
| 404 | `not_found` | 그 id의 대상이 없거나 없는 경로 |
| 405 | `method_not_allowed` | 그 경로에서 받지 않는 메서드 |
| 409 | `conflict` | 같은 id가 이미 있음 |
| 409 | `invalid_transition` | 규칙에 없는 단계 전환 |
| 413 | `too_large` | 본문이 100KB를 넘음 |
| 500 | `server_error` | 저장소 오류 등 |

## 3. 업무 항목 (Overview)

### 3-1. 데이터 모델 — `hr_work_items`

| 열 | 형식 | 설명 |
|---|---|---|
| `id` | text, PK | 서버가 `wi-<8자>`로 만든다. 등록할 때 직접 줄 수도 있다(다른 기록과 짝지을 때) |
| `mission` | text | `recruiting` · `onboarding` · `probation` · `one-on-one` · `offboarding` |
| `stage` | text | `hr_review`(HR 검토 대기) · `leader_decision`(현업 리더 판단 대기) · `done`(완료) |
| `subject` | text | 대상 / 안건 (200자) |
| `detail` | text | 보조 설명 (500자) |
| `ai_status` | text | `AI 분석 완료` 같은 표시 문구 |
| `decision_label` | text | 필요한 의사결정 문구 |
| `action_label` | text | 바로가기 문구 |
| `path` | text | 눌렀을 때 갈 앱 안의 경로 |
| `due_date` | date | 검토 기한 |
| `ai_generated_at` | timestamptz | AI가 초안·분석을 만든 때. 등록 시각으로 채운다 |
| `completed_at` | timestamptz | `done`으로 바뀐 때. 다시 열면 비운다 |
| `source_ref` | text | 짝이 되는 원본 기록 (예: `onboarding_questions:Q-1a2b3c4d`) |

테이블 SQL은 `docs/supabase-onboarding.sql` 4절에 있다.

### 3-2. 단계 전환 규칙

```
            HR 검토 완료, 리더에게 넘김              리더 판단 완료
hr_review ───────────────────────────▶ leader_decision ─────────────▶ done
    │  ◀───────────────────────────────────┘ 수정 요청                 │
    └──────────────── HR 선에서 종결 ─────────────────────────────────▶│
    ◀──────────────────────────── 다시 열기 ───────────────────────────┘
```

| 지금 | 갈 수 있는 단계 |
|---|---|
| `hr_review` | `leader_decision`, `done` |
| `leader_decision` | `done`, `hr_review` |
| `done` | `hr_review` |

- 단계는 `transition` API로만 바꾼다. 수정(PATCH)에 `stage`를 넣으면 400이다. 단계가 바뀔 때 `completed_at`을 함께 맞춰야 지표가 틀어지지 않기 때문이다.
- 이미 그 단계인 항목에 같은 전환을 다시 보내면 오류 없이 현재 상태를 돌려준다(같은 요청이 두 번 가도 안전).
- **AI는 단계를 바꾸지 않는다.** 전환은 사람이 화면에서 누른 결과로만 일어난다(설계 원칙 «판정은 사람이 한다»).

### 3-3. 지표 계산 규칙

| 지표 | 계산 |
|---|---|
| HR 검토 대기 건수 | `stage = hr_review`인 행 수 |
| 현업 리더 판단 대기 | `stage = leader_decision`인 행 수. 설명에 미션별 건수 |
| AI 분석 자동화 처리 | `ai_generated_at`이 최근 30일 안인 행 수 |
| 주간 완료율 | 기한이 최근 7일(오늘 포함) 안인 행 가운데, 기한 안에 완료한 건 ÷ (완료한 건 + 기한이 지난 대기 건). 오늘이 기한인 대기 건은 아직 늦지 않았으므로 분모에서 뺀다. 대상이 없으면 `null` |
| 오늘의 대기 목록 | `done`이 아니고 기한이 오늘이거나 지난 행. 기한 빠른 순 |

지표는 날짜에 따라 달라진다. 내일이 되면 «오늘의 목록»과 «최근 7일» 범위가 하루씩 움직인다.

### 3-4. API

#### `GET /api/overview` — 대시보드

응답 200

```json
{
  "asOf": "2026-11-29T12:00:00.000Z",
  "store": "supabase",
  "kpis": [{ "id": "hr-review", "label": "HR 검토 대기 건수", "value": 14, "unit": "건", "badge": { "label": "확인 필요", "tone": "warning" }, "description": "…" }],
  "missions": [{ "code": "MISSION 01", "path": "/recruiting", "title": "채용 (Recruiting)", "description": "…", "badge": { "label": "HR 검토 5건", "tone": "warning" }, "meta": "리더 판단 4건 · 최근 30일 AI 처리 61건" }],
  "queue": [{ "id": "wi-p05", "mission": "채용", "path": "/recruiting", "subject": "…", "detail": "…", "aiStatus": "AI 분석 완료", "decision": { "label": "HR 검토 대기", "tone": "warning" }, "action": "검토하기", "stage": "hr_review", "dueDate": "2026-11-28", "overdue": true }],
  "pendingTotal": 21
}
```

온보딩 카드의 `meta`(입사자 수, 평균 완료율)는 온보딩 테이블에서 실제로 계산한 값이다. 각 지표의 `path`(예: `/work-items?view=hr-review`)는 그 숫자를 이루는 업무 목록 화면이다.

#### `GET /api/work-items` — 목록

| 쿼리 | 값 | 설명 |
|---|---|---|
| `view` | `hr-review` · `leader-decision` · `pending` · `ai` · `weekly` | Overview 지표와 같은 범위. 지표를 눌렀을 때 그 숫자만큼 나온다. `weekly`는 항목마다 `onTime`, 응답에 기한 내 완료 수 `onTime`이 붙는다 |
| `mission` | 미션 id | |
| `stage` | `hr_review` · `leader_decision` · `done` · `pending` | `pending`은 완료가 아닌 것 전부 |
| `due` | `today` · `overdue` · `week` · `upcoming` | `week`은 오늘부터 7일, `upcoming`은 내일 이후 |
| `q` | 글자 | 안건·설명에 포함된 것 |
| `limit` | 1~500 (기본 100) | |

응답 200: `{ "view": "pending", "viewLabel": "전체 대기", "total": 21, "items": [ <업무 항목> ] }` — 기한 빠른 순.

#### `POST /api/work-items` — 등록

| 칸 | 필수 | 규칙 |
|---|---|---|
| `mission` | 예 | 미션 id 다섯 개 중 하나 |
| `subject` | 예 | 1~200자 |
| `dueDate` | 예 | `YYYY-MM-DD` |
| `stage` | 아니요 | `hr_review`(기본) 또는 `leader_decision`. `done`으로는 등록할 수 없다 |
| `detail` · `aiStatus` · `decisionLabel` · `actionLabel` · `sourceRef` | 아니요 | 글자. 넘치면 잘라 저장 |
| `path` | 아니요 | `/`로 시작하는 앱 안의 경로. 기본은 미션 화면 |
| `id` | 아니요 | 영문·숫자·`_ : . -` 80자 이내. 이미 있으면 409 |

```bash
curl -s -X POST http://localhost:19070/api/work-items -H 'content-type: application/json' \
  -d '{"mission":"recruiting","subject":"홍길동 · QA Engineer","detail":"JD 적합도 80점","dueDate":"2026-12-02"}'
```

응답 201: 만들어진 업무 항목.

```json
{ "id": "wi-3f9a1c2b", "mission": "recruiting", "missionLabel": "채용", "stage": "hr_review", "stageLabel": "HR 검토 대기", "subject": "홍길동 · QA Engineer", "detail": "JD 적합도 80점", "aiStatus": "AI 분석 완료", "decisionLabel": "HR 검토 대기", "actionLabel": "검토하기", "path": "/recruiting", "dueDate": "2026-12-02", "overdue": false, "aiGeneratedAt": "2026-11-29T12:00:00.000Z", "completedAt": null, "sourceRef": null }
```

#### `GET /api/work-items/<id>` — 한 건

응답 200: 업무 항목. 없으면 404.

#### `PATCH /api/work-items/<id>` — 내용 수정

보낸 칸만 바꾼다. 규칙은 등록과 같고, `stage`는 받지 않는다(400). 바꿀 값이 하나도 없으면 400.

```bash
curl -s -X PATCH http://localhost:19070/api/work-items/wi-3f9a1c2b -H 'content-type: application/json' \
  -d '{"detail":"JD 적합도 85점 (재분석)","dueDate":"2026-12-03"}'
```

#### `POST /api/work-items/<id>/transition` — 단계 전환

| 칸 | 필수 | 규칙 |
|---|---|---|
| `to` | 예 | `hr_review` · `leader_decision` · `done` |
| `decisionLabel` | 아니요 | 결과 문구(40자). 없으면 단계 이름, `done`이면 `검토 완료` |

```bash
curl -s -X POST http://localhost:19070/api/work-items/wi-3f9a1c2b/transition -H 'content-type: application/json' \
  -d '{"to":"leader_decision"}'
```

응답 200: 바뀐 업무 항목. 규칙에 없는 전환이면 409 `invalid_transition`.

#### `DELETE /api/work-items/<id>` — 삭제

응답 200: `{ "ok": true, "id": "…" }`. 없으면 404. 잘못 등록한 항목을 지우는 용도이고, 끝난 일은 지우지 말고 `done`으로 바꾼다(지우면 AI 처리 건수와 완료율에서 빠진다).

#### `POST /api/overview/reset` — 데모 초기화

업무 항목을 **모두 지우고** 오늘 날짜 기준 예시 데이터 128건을 다시 넣는다. 본문에 `{ "confirm": "reset" }`이 없으면 400이다. 터미널에서는 `npm run seed:overview -- --reset`이 같은 일을 한다.

## 4. 온보딩

| API | 입력 | 하는 일 |
|---|---|---|
| `GET /api/onboarding` | — | 화면 전체 상태: 입사자, 체크리스트, 입사자별 진행률, 미답변 질문, 질문 순위 |
| `GET /api/onboarding/suggestions` | — | 제시질문 목록 |
| `POST /api/onboarding/ask` | `{ message, history?, stream? }` | 규정 색인에서 답한다. 답하지 못했거나 문서끼리 다르면 미답변 질문을 만들어 `question`으로 함께 돌려준다. 모든 질문을 기록한다 |
| `POST /api/onboarding/checklist` | `{ itemId, done }` | 현재 입사자의 체크 상태 저장 |
| `POST /api/onboarding/questions/<id>/answer` | `{ answer, source?, scope }` | HR 공식 답변 등록. `scope`가 `all`이면 규정 색인에 넣는다 |
| `POST /api/onboarding/remind` | — | 체크리스트 미완료 입사자에 리마인드 시각 기록 |

검증 규칙

| API | 규칙 |
|---|---|
| `ask` | `message` 1~500자(넘치면 자름). `history`는 최근 6개까지, `from`이 `user`·`ai`인 것만 받는다 |
| `checklist` | `itemId`가 체크리스트에 없으면 404 |
| `answer` | `answer` 10자 이상, `scope`는 `all` 또는 `single`. 질문이 없으면 404 |

`ask`의 스트리밍(`stream: true`)은 SSE로 `found` → `delta`… → `result` 순서로 보낸다. 마지막 `result`가 최종 답이고 모양은 스트리밍이 아닐 때의 응답과 같다.

현재 입사자는 로그인 없이 `H-01`로 고정이다.

## 5. 화면 사이의 연결

**온보딩 → Overview (구현).** 도우미가 질문을 HR에 넘기면 업무 항목이 `hr_review`로 등록되고, HR이 답을 등록하면 `done`이 된다. 짝은 id로 맞춘다: 질문 `Q-xxxx` ↔ 업무 항목 `wi-q-Q-xxxx`. 업무 항목 쪽 저장이 실패해도 온보딩 동작은 계속한다.

**나머지 미션 화면 (미연결).** 채용·수습평가·원온원·오프보딩 화면의 쓰기 동작은 아직 화면 로컬 상태라 Overview에 반영되지 않는다. 연결할 때는 다음 세 지점에서 업무 항목 API를 부르면 된다.

| 화면에서 일어나는 일 | 부를 API |
|---|---|
| AI 분석·초안이 만들어짐 | `POST /api/work-items` (`stage: hr_review`) |
| HR이 검토를 마치고 리더에게 넘김 | `POST /api/work-items/<id>/transition` `{ "to": "leader_decision" }` |
| 리더가 판단을 확정함 / HR 선에서 종결 | `POST /api/work-items/<id>/transition` `{ "to": "done" }` |

## 6. 데모용 초기 데이터

`hr_work_items`가 비어 있으면 서버가 처음 읽을 때 128건을 자동으로 넣는다(`server/data/overviewSeed.js`). 날짜는 넣는 날을 기준으로 만든다.

| 구분 | 건수 | 구성 |
|---|---|---|
| HR 검토 대기 | 14 | 채용 5 · 온보딩 3 · 수습평가 2 · 원온원 2 · 오프보딩 2 |
| 현업 리더 판단 대기 | 7 | 채용 4 · 수습평가 2 · 오프보딩 1 |
| 완료 | 107 | 채용 52 · 온보딩 18 · 수습평가 12 · 원온원 17 · 오프보딩 8 |
| **합계 (AI 처리)** | **128** | 모두 최근 30일 안에 AI가 만든 것으로 넣는다 |

주간 완료율 92%는 최근 7일에 기한이 온 25건 가운데 기한 안에 끝낸 23건으로 맞췄다(나머지 2건은 기한이 지난 대기 건).

- 인물과 안건은 모두 가상 예시다.
- 지표가 날짜를 따라 움직이므로, 넣은 날에서 며칠 지나면 숫자가 달라진다. **시연 당일에 `npm run seed:overview -- --reset`으로 다시 맞춘다.**
- 도우미가 질문을 HR에 넘기면 HR 검토 대기가 15로 늘어난다. 정상 동작이다.

## 7. 화면

| 화면 | 경로 | 쓰는 API |
|---|---|---|
| Overview | `/` | `GET /api/overview`. 지표 카드를 누르면 아래 목록으로 간다 |
| 검토 · 의사결정 업무 | `/work-items?view=<view>` | `GET /api/work-items?view=`, `POST /api/work-items/<id>/transition` |

업무 목록 화면의 처리 버튼은 헤더의 역할(HR 담당자 / 현업 리더)에 따라 열린다. `hr_review` 항목은 HR 담당자, `leader_decision` 항목은 현업 리더만 누를 수 있고, 아니면 안내 문구만 보인다. 이 잠금은 화면에서만 하는 것이고 서버는 역할을 확인하지 않는다(로그인이 없다).

등록·수정·삭제는 아직 화면이 없고 API로만 할 수 있다.

## 8. 구현 위치

| 파일 | 내용 |
|---|---|
| `server/api.js` | 경로 분기, 본문 읽기, 오류 응답 |
| `server/overviewService.js` | 업무 항목 검증·단계 전환·지표 계산 |
| `server/onboardingService.js` | 온보딩 업무 로직 |
| `server/db.js` | Supabase/메모리 저장소 |
| `server/data/overviewSeed.js` | 데모용 초기 데이터 |
| `src/features/overview/OverviewPage.jsx` · `WorkItemsPage.jsx` | Overview, 업무 목록 화면 |
| `scripts/seed-overview.mjs` | 초기 데이터 넣기·초기화 |
| `docs/supabase-onboarding.sql` | 테이블 SQL |
