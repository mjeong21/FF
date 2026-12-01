# 백엔드 작업 · 정기 실행 설계

> 기준: 2026-11-30 · 상태: **설계만 있고 구현 전** · 읽는 사람: 팀원, 이후 이 저장소를 고치는 사람
> 범위: 아직 실제로 동작하지 않는 것 전부([api-design.md](api-design.md) 9-3절의 동작 8개, 서버 역할 확인, 온보딩 데이터팩 반영)에 대한 **백엔드 API와 정기 실행(cron)**. 공통 규칙(주소·오류 모양·저장소)은 api-design.md 2절을 그대로 따른다.
> **화면은 범위 밖이다.** 채용·수습평가·원온원·오프보딩 화면 파일은 고치지 않는다. 화면 없이도 지금 화면이 그대로 동작하도록 API를 설계하고(1-1), 화면에서 바꾸면 좋은 것은 9절에 안내로만 적는다.

## 1. 대상과 방향

| # | 화면 | 지금 | 바꿀 것 | 방식 |
|---|---|---|---|---|
| 1 | 채용 | 분석 실행 시각만 기록 | JD 요건과 이력서로 적합성 분석 초안 생성 | 작업 `recruiting.analyze` |
| 2 | 채용 | 이력서 파일 이름만 저장 | 본문을 받아 가린 뒤 저장, 지원자 생성 | API + 가림 처리(4절) |
| 3 | 수습평가 | 재생성 시각만 기록 | 평가 항목·질문 초안 생성 | 작업 `probation.criteria` |
| 4 | 수습평가 | 확정 기록만 | 평가자에게 요청 알림 | 알림(5절) |
| 5 | 원온원 | 동기화 시각만 기록 | 면담 기록을 읽어 와 분석 갱신 | 작업 `one-on-one.sync` + 정기 실행 |
| 6 | 원온원 | 등록만 | 담당 리더에게 알림 | 알림 |
| 7 | 오프보딩 | 상태만 변경 | 리더에게 전달 알림 | 알림 |
| 8 | 온보딩 | 리마인드 시각만 기록 | 미완료자에게 알림 | 알림 + 정기 실행 |
| 9 | 전체 | 역할 잠금이 화면에만 있음 | 서버가 역할을 보고 거절·기록 | 7절 |
| 10 | 온보딩 | 입사자 6명·20항목이 예시 | 데이터팩의 56항목과 기한 규칙 반영 | 8절 |

세 가지 부품으로 나뉜다.

- **작업(job)** — AI 호출처럼 몇 초~몇 분 걸리는 일. 요청은 바로 `202`로 답하고 뒤에서 처리한다.
- **알림(outbox)** — 사람에게 보내는 메시지. 먼저 DB에 쌓고, 보내는 방법은 갈아 끼운다.
- **정기 실행(cron)** — 사람이 누르지 않아도 정해진 시각에 도는 일.

지켜야 할 제약(데이터팩 `00_공통/05`, `06`)은 그대로다.

- LLM은 Claude만 쓴다. 호출 경로는 온보딩 도우미와 같은 LiteLLM(:19060)이다.
- 이력서·평가·면담·퇴사 인터뷰는 **가린 뒤에만** AI에 넣는다. 연봉·처우, 연락처·주소·주민번호는 가린 뒤에도 넣지 않는다.
- AI는 초안만 만든다. 작업은 검토 단계(`status`)를 바꾸지 않는다. 합격·전환·전달은 사람이 누른다.
- 127.0.0.1에서만 돈다. 클라우드에서 도는 스케줄러는 쓰지 않는다(3-1).

### 1-1. 화면을 고치지 않고 넣는 규칙

지금 화면이 부르는 경로·본문·응답을 그대로 받아야 한다.

| 규칙 | 내용 |
|---|---|
| 경로와 메서드 | 기존 것은 바꾸지 않는다. 새 기능은 새 경로로 낸다 |
| 상태 코드 | 기존 경로는 지금처럼 `200`(등록은 `201`)을 유지한다. `202`는 새 경로에서만 쓴다 |
| 응답 필드 | 지금 화면이 읽는 필드를 **지우거나 뜻을 바꾸지 않고**, 새 필드만 더한다 |
| 요청 본문 | 지금 모양을 계속 받는다. 새 값은 선택 항목으로 더한다 |
| 역할 확인 | 화면이 역할을 보내지 않으므로, 보내지 않은 요청은 지금처럼 통과시킨다(7절) |

지금 화면이 읽는 필드는 다음과 같다. 이 값들은 계속 채운다.

| 경로 | 화면이 읽는 것 | 설계 뒤의 뜻 |
|---|---|---|
| `POST /api/recruiting/analyze` | `candidates`, `analyzed` | 지금 시점의 지원자 목록, **분석을 등록한** 지원자 수 |
| `POST /api/recruiting/resumes` | `resumes`, `added` | 그대로 |
| `POST /api/probation/targets/<id>/criteria/regenerate` | 대상자 기록 전체 | 그대로(초안은 작업이 끝난 뒤 바뀐다) |
| `POST /api/one-on-one/sync` | `sync.count` 등 | 그대로(값은 작업이 끝난 뒤 바뀐다) |

화면을 고치기 전에는 버튼을 누른 직후가 아니라 **다시 들어왔을 때** 새 결과가 보인다(조회 훅이 매번 새로 읽는다). 누른 자리에서 바로 보이게 하는 것은 9절의 화면 작업이다.

## 2. 작업 (job)

### 2-1. 왜 비동기인가

Claude 한 번 호출에 3~5초가 걸린다(로컬 브리지 기준). 지원자 4명 분석이면 20초 안팎이라 요청 하나로 기다리게 할 수 없다. 요청은 작업을 등록하고 바로 답하며, 화면은 작업 상태를 2초마다 읽는다.

### 2-2. 테이블 — `hr_jobs`

| 열 | 형식 | 설명 |
|---|---|---|
| `id` | text, PK | `job-<8자>` |
| `type` | text | 2-4의 작업 이름 |
| `status` | text | `queued` → `running` → `succeeded` · `failed` · `canceled` |
| `target_ref` | text | 대상 기록. `recruiting_candidates:C-1042` 모양(`source_ref`와 같은 규칙) |
| `dedupe_key` | text, unique(부분) | `<type>:<target_ref>`. `queued`·`running`인 동안만 유일 — 같은 대상에 같은 작업이 겹치지 않게 한다 |
| `payload` | jsonb | 입력(대상 id, 옵션). **본문·개인정보는 넣지 않는다** — 작업이 돌 때 DB에서 읽는다 |
| `result` | jsonb | 요약(만든 항목 수 등). AI가 쓴 내용은 대상 테이블에 저장하고 여기는 요약만 |
| `error` | text | 실패 이유(사람이 읽는 문장) |
| `attempts` | int | 시도 횟수. 최대 3 |
| `run_after` | timestamptz | 이 시각 이후에 집는다(재시도 간격: 30초, 2분) |
| `requested_by` | text | `hr` · `leader` · `cron:<이름>` |
| `model` · `prompt_version` | text | 어떤 모델·프롬프트로 만들었는지(결과 추적용) |
| `created_at` · `started_at` · `finished_at` | timestamptz | |

### 2-3. 처리 규칙

- **집기**: 워커가 `PATCH hr_jobs?id=eq.<id>&status=eq.queued` 로 `running`을 쓴다. 돌아온 행이 있으면 내가 집은 것이다(PostgREST 조건부 수정이라 워커가 둘이어도 한 번만 집힌다).
- **동시 실행**: 2개. 브리지가 CLI를 감싼 것이라 더 늘려도 빨라지지 않는다.
- **출력 검증**: AI 답은 JSON으로 받고 모양을 검사한다. 맞지 않으면 대상 기록을 건드리지 않고 재시도한다. 세 번 실패하면 `failed`.
- **근거 없는 내용 방지**: 프롬프트는 받은 자료 안에서만 쓰게 하고, 항목마다 근거 문장을 함께 내게 한다. 근거 문장이 입력에 없으면 그 항목을 버린다.
- **멈춘 작업**: `running`이 10분을 넘으면 `queued`로 되돌린다(정기 실행 `jobs.reap`).
- **LiteLLM이 꺼져 있으면**: 작업은 `failed`가 되고 이유를 남긴다. 예시 데이터로 대신 채우지 않는다.

### 2-4. 작업 종류

| `type` | 입력(가린 뒤) | 대상 테이블에 쓰는 것 | 하지 않는 것 |
|---|---|---|---|
| `recruiting.analyze` | 공고의 자격 요건, 이력서 가린 본문 | `recruiting_candidates.analysis`(충족·부족 항목과 근거, 면접 질문), `score`, `analyzed_at` | `status` 변경, 합격·불합격 표현 |
| `probation.criteria` | 포지션, 같은 포지션의 과거 평가 항목 | `probation_targets.criteria.items`(초안), `regeneratedAt` | `criteria.confirmed` 변경 |
| `one-on-one.sync` | (AI 호출 없음) 면담 기록 원본 | `one_on_one_records` upsert, `hr_mission_insights[one-on-one:sync]` | 오프더레코드 표시가 있는 기록 저장 |
| `one-on-one.analyze` | 면담 기록 가린 본문 | `hr_mission_insights[one-on-one:keywords · teamIssues]` | 개인별 평가 |

`one-on-one.sync`가 새 기록을 가져오면 `one-on-one.analyze`를 이어서 등록한다.

점수(`score`)는 AI가 직접 매기지 않고 **충족한 필수 요건 수 ÷ 전체 필수 요건 수**로 서버가 계산한다. 같은 이력서에 같은 점수가 나오게 하려는 것이다.

### 2-5. API

기존 경로는 1-1 규칙대로 지금 응답에 `job`(또는 `jobs`)만 더한다. `simulated`는 워커가 없거나 가린 본문이 없어 작업을 등록하지 못했을 때만 `true`다.

| 메서드 · 경로 | 본문 | 응답 |
|---|---|---|
| `POST /api/recruiting/analyze` | `{ candidateIds?: string[] }` 없으면 `HR_REVIEW`·`REVISION_REQUESTED` 전체 | `200 { analyzed, candidates, simulated, jobs: [job…], skipped: [{ id, reason }] }` 지원자 한 명에 작업 하나. 가린 본문이 없거나 가림 확인이 안 된 지원자는 `skipped` |
| `POST /api/probation/targets/<id>/criteria/regenerate` | — | `200` 대상자 기록 + `job` · 이미 확정된 기준이면 `409 conflict`(지금과 같음) |
| `POST /api/one-on-one/sync` | — | `200 { sync, simulated, job }` |
| `GET /api/jobs/<id>` | — | `200 job` |
| `GET /api/jobs?type=&status=&targetRef=` | — | `200 { items }` 최근 50건 |
| `POST /api/jobs/<id>/cancel` | — | `200 job` · `queued`일 때만, 아니면 `409` |
| `POST /api/jobs/<id>/retry` | — | `200 job` · `failed`일 때만 |

같은 대상에 진행 중인 작업이 있으면 새로 만들지 않고 그 작업을 `200`으로 돌려준다.

```json
{ "id": "job-3f9a12c0", "type": "recruiting.analyze", "status": "running",
  "targetRef": "recruiting_candidates:C-1042", "attempts": 1,
  "result": null, "error": null, "createdAt": "2026-11-30T01:00:00Z" }
```

작업 상태를 읽어 화면에 보여 주는 방법은 9절에 있다.

## 3. 정기 실행 (cron)

### 3-1. 어디서 돌리나

| 방법 | 판단 |
|---|---|
| Supabase `pg_cron` | **쓰지 않는다.** 클라우드에서 돌아 127.0.0.1의 LiteLLM에 닿지 못하고, 로컬 실행 전용 제약과도 맞지 않는다 |
| Vite 미들웨어 안의 타이머 | 쓰지 않는다. 개발 서버가 다시 뜰 때마다 끊기고, 파일을 고치면 중복으로 뜬다 |
| **별도 워커 프로세스** `npm run worker` | **채택.** `services/`의 다른 서비스처럼 따로 띄운다. 1분마다 시각을 확인해 일정에 맞는 일을 등록하고, 대기 중인 작업과 알림을 처리한다 |

워커가 꺼져 있으면 화면은 그대로 동작하고 작업만 `queued`로 남는다. 일정 한 건만 손으로 돌릴 때는 `npm run job -- <이름>`을 쓴다(macOS `launchd`나 `crontab`에 걸 수도 있다).

### 3-2. 겹치지 않게 — `hr_cron_runs`

| 열 | 형식 | 설명 |
|---|---|---|
| `name` · `slot` | text, **둘을 묶어 PK** | `slot`은 그 회차의 시각(`2026-12-01T09:00+09:00`) |
| `status` | text | `running` · `succeeded` · `failed` |
| `summary` | jsonb | 처리 건수 |
| `started_at` · `finished_at` | timestamptz | |

회차를 시작할 때 행을 넣는다. 이미 있으면(PK 충돌) 다른 워커가 돌렸거나 이미 끝난 것이므로 건너뛴다. 워커가 꺼져 있던 동안 지난 회차는 **가장 최근 것 하나만** 뒤늦게 돌린다.

### 3-3. 일정

시각은 한국 시간이다. 정의는 코드(`server/jobs/schedule.js`)에 두고 DB에는 실행 기록만 둔다.

| 이름 | 언제 | 하는 일 | 만드는 것 |
|---|---|---|---|
| `outbox.dispatch` | 1분마다 | `pending` 알림을 보낸다(5절) | — |
| `jobs.reap` | 5분마다 | 10분 넘게 `running`인 작업을 되돌린다 | — |
| `one-on-one.sync` | 매일 06:00 | 면담 기록 동기화 → 분석 | 작업 2개 |
| `onboarding.remind` | 평일 09:00 | «독려 필요»(입사 5일차 이후 완료율 50% 미만)이고 24시간 안에 리마인드가 없던 입사자 | 알림, `reminded_at` |
| `probation.deadline` | 평일 09:00 | 수습 종료 14일·7일 전인데 평가 응답이 덜 모인 대상자 | 평가자 알림, Overview 업무 항목(없을 때만) |
| `recruiting.stale` | 평일 09:00 | `LEADER_APPROVAL`로 3영업일 넘게 머문 지원자 | 리더 알림 |
| `one-on-one.overdue` | 평일 09:00 | 기한이 지났는데 `done`이 아닌 후속 조치 | 담당 리더 알림 |

채용 분석과 평가 질문 생성은 정기 실행에 넣지 않는다. 사람이 자료를 넣은 직후에 누르는 일이고, 누르지 않은 AI 호출은 비용만 든다.

### 3-4. API

| 메서드 · 경로 | 응답 |
|---|---|
| `GET /api/cron` | `200 { items: [{ name, schedule, lastRun, nextSlot }], worker: { alive, seenAt } }` |
| `POST /api/cron/<name>/run` | `202 { run }` 지금 한 번 돌린다(시연용). 같은 분에 다시 누르면 `409` |

`worker.alive`는 워커가 1분마다 남기는 시각(`hr_mission_insights[system:worker]`)이 2분 안이면 참이다. 화면은 이것이 거짓일 때 «작업 처리기가 꺼져 있습니다»를 보여 줄 수 있다.

## 4. 이력서 본문과 가림 처리

### 4-1. API

`POST /api/recruiting/resumes`

```json
{ "jobId": "JD-PD-03", "files": [{ "name": "Resume_홍길동.pdf", "text": "…본문…" }] }
```

`files`의 원소는 지금 화면이 보내는 **문자열(파일 이름)** 도 계속 받는다. 그 경우 지금처럼 이름만 저장하고 지원자를 만들지 않으며, 그 이력서는 분석 대상에서 빠진다. 아래 처리는 `text`가 있는 원소에만 한다.

| 처리 | 내용 |
|---|---|
| 1. 가리기 | 4-2 규칙으로 본문을 가린다 |
| 2. 저장 | `recruiting_resumes`에 `masked_text`, `mask_report`(가린 항목별 개수), `file_name`(번호로 바꾼 이름), 그리고 암호화한 원문(4-4) |
| 3. 지원자 생성 | `recruiting_candidates`에 `HR_REVIEW`로 한 명 추가. `analysis`는 비어 있다 |
| 4. 응답 | `200 { added, resumes, candidates, masked: [{ name, report }] }`. 분석은 자동으로 시작하지 않는다 |

Supabase에는 **가린 본문**(`masked_text`, AI 입력용)과 **원문**(연락처·주소·주민번호를 AES-256으로 암호화, 4-4)을 함께 저장한다. AI에는 가린 본문만 들어가고 원문은 어떤 작업도 읽지 않는다. 서버는 PDF·DOCX를 읽지 않고 `text`만 받는다. 이 경로만 본문 크기 제한을 1MB로 올린다.

### 4-2. 가림 규칙 (`server/masking.js`)

데이터팩 `05_AI_사용_보안_가이드.md` 2부 3절을 그대로 옮긴 것이다.

| 항목 | 처리 | 방법 |
|---|---|---|
| 전화·이메일·주민번호 | 지운다 | 정규식 |
| 주소 | 지운다 | 시·도·구·로·길 패턴이 있는 줄 |
| 연봉·처우 | 문장을 지우고 «처우 협의 중» 상태만 | «연봉»·«희망 연봉»·금액 패턴이 있는 줄 |
| 이름 | `지원자-<공고>-<순번>` | 파일 이름과 본문 첫 부분의 이름을 찾아 본문 전체에서 바꾼다 |
| 파일 이름 | `지원자-<공고>-<순번>.pdf` | |
| 전 직장·학교 | 업종·종류로 | 규칙만으로는 빠지는 것이 생긴다 — 사람이 확인한다(4-3) |

가림 뒤에도 전화·이메일 패턴이 남아 있으면 저장하지 않고 `400`으로 돌려준다. 이름과 번호를 잇는 대조표는 `recruiting_candidates.name`에만 있고 AI 입력에는 들어가지 않는다.

### 4-3. 가림 확인

회사·학교 이름 같은 고유명사는 규칙으로 다 잡지 못한다. 그래서 HR 담당자가 가린 본문을 보고 고친 뒤 확인하는 단계를 둔다.

| 메서드 · 경로 | 본문 | 응답 |
|---|---|---|
| `GET /api/recruiting/resumes/<id>` | — | `200 { id, fileName, maskedText, maskReport, maskConfirmedAt }` |
| `PATCH /api/recruiting/resumes/<id>` | `{ maskedText }` | `200` 이력서. 고친 본문도 4-2 검사를 다시 거친다(전화·이메일이 남으면 `400`). 고치면 확인이 풀린다 |
| `POST /api/recruiting/resumes/<id>/mask-confirm` | — | `200` 이력서. `mask_confirmed_at`, `mask_confirmed_role`을 남긴다. 역할은 `hr`만 |

`recruiting.analyze`는 **확인된 이력서만** 분석한다. 확인되지 않은 지원자는 `skipped`에 `reason: 'mask_unconfirmed'`로 들어간다.

확인 버튼은 화면 작업이라 이 설계에서는 만들지 않는다(9절 3번). 버튼이 생기기 전에는 API를 직접 불러 확인한다.

```bash
curl -s -X POST http://localhost:19070/api/recruiting/resumes/<id>/mask-confirm
```

### 4-4. 원문 저장과 암호화 (`server/crypto.js`)

원문을 Supabase에 두되 연락처·주소·주민번호는 평문으로 남기지 않는다.

**저장 모양.** 원문에서 찾은 개인정보 자리를 표식으로 바꾼 본문과, 그 값을 암호화한 목록을 따로 둔다. 그리고 원문 전체도 암호화해 둔다.

| 열 | 내용 |
|---|---|
| `raw_text` | 원문에서 전화·이메일·주소·주민번호 자리를 `⟦PII:1⟧` 같은 표식으로 바꾼 본문. 이름·경력·회사명은 그대로 |
| `pii_enc` | jsonb. `[{ n: 1, kind: 'phone' \| 'email' \| 'address' \| 'rrn', value: '<암호문>' }]` |
| `raw_enc` | 원문 전체의 암호문 |
| `enc_key_id` | 어떤 키로 암호화했는지(`v1`) |

`raw_enc`를 따로 두는 이유는 규칙이 놓친 값 때문이다. 정규식이 못 잡은 연락처·주소가 있으면 `raw_text`에 평문으로 남는다. 그래서 `raw_text`는 **가림 확인(4-3)이 끝날 때 채우고**, 그 전에는 `raw_enc`만 있다. HR 담당자가 가린 본문에서 고유명사나 놓친 연락처를 고치면 같은 자리를 `raw_text`에서도 표식으로 바꾼다.

**암호화 방식.**

| 항목 | 값 |
|---|---|
| 알고리즘 | AES-256-GCM (Node 내장 `node:crypto`, 의존성 추가 없음) |
| 키 | `.env.local`의 `AES_256_ENCRYPTION_KEY` — 16진수 64자(32바이트). 모양이 다르면 서버가 시작할 때 이유를 남기고 이력서 본문 저장을 거절한다 |
| IV | 값마다 새로 만든 12바이트 난수. 같은 전화번호도 매번 다른 암호문이 된다 |
| 묶기(AAD) | `recruiting_resumes:<id>:<kind>` — 암호문을 다른 행에 옮겨 붙이면 풀리지 않는다 |
| 저장 형식 | `v1.<iv>.<tag>.<암호문>` (각각 base64url) |

**규칙.**

- 키가 없거나 모양이 틀리면 `POST /api/recruiting/resumes`의 본문 저장은 `503 encryption_unavailable`로 거절한다. **평문으로 대신 저장하지 않는다.** 파일 이름만 보내는 지금 화면의 요청은 영향이 없다.
- Supabase를 못 읽어 메모리로 동작할 때도 똑같이 암호화한다.
- 키는 서버 측에서만 쓴다. `VITE_` 접두사를 붙이지 않고, 응답·로그·오류 문장·작업 `payload`에 키와 평문 개인정보를 쓰지 않는다. `.env.example`에는 이름만 빈 값으로 둔다.
- 검색은 지원하지 않는다(암호문이 매번 달라 같은 값끼리 비교할 수 없다). 중복 지원자 확인이 필요해지면 그때 이메일의 HMAC 열을 따로 설계한다.
- **키를 잃으면 원문을 되살릴 수 없다.** 키 백업은 저장소 밖에서 한다.
- 키 교체: 새 키를 `AES_256_ENCRYPTION_KEY`에, 옛 키를 `AES_256_ENCRYPTION_KEY_PREV`에 두고 `npm run job -- crypto.rotate`를 돌린다. 옛 키로 풀어 새 키로 다시 쓰고 `enc_key_id`를 올린다.

**원문 보기.**

| 메서드 · 경로 | 응답 |
|---|---|
| `GET /api/recruiting/resumes/<id>/original` | `200 { id, text, pii: [{ kind, value }] }` 복호화한 원문. 역할 `hr`만(7절), 헤더가 없으면 `403` — 이 경로는 헤더 없는 요청을 통과시키지 않는다 |

볼 때마다 `hr_access_log(id, resource_ref, action, role, at)`에 한 줄 남긴다.

**이 암호화가 막는 것과 못 막는 것.** Supabase 대시보드나 DB 사본을 본 사람은 연락처·주소·주민번호를 읽지 못한다. 반면 이 서버에 닿을 수 있는 사람은 위 경로로 원문을 볼 수 있다. 로그인이 없어 역할 헤더는 누구나 바꿀 수 있기 때문이다(7절). 지금은 127.0.0.1에서만 받으므로 이 PC를 쓰는 사람으로 한정되고, 외부에 열려면 인증이 먼저다.

## 5. 알림 (outbox)

### 5-1. 테이블 — `hr_outbox`

| 열 | 형식 | 설명 |
|---|---|---|
| `id` | text, PK | `nt-<8자>` |
| `kind` | text | `probation.request` · `one-on-one.action` · `offboarding.report` · `onboarding.remind` · `recruiting.stale` … |
| `recipient` | text | 받는 사람(화면에 나오는 이름·역할 그대로) |
| `title` · `body` | text | 본문에는 **링크와 요지만** 쓴다. 평가 내용·면담 내용은 넣지 않는다 |
| `source_ref` | text | 근거 기록 |
| `status` | text | `pending` → `sent` · `failed` · `skipped` |
| `channel` | text | 보낸 방법 |
| `dedupe_key` | text, unique | `<kind>:<source_ref>:<날짜>` — 같은 알림이 하루에 두 번 가지 않게 |
| `created_at` · `sent_at` | timestamptz | |

### 5-2. 보내는 방법

쓰기 API와 정기 실행은 알림을 **쌓기만** 하고, 보내는 일은 `outbox.dispatch`가 어댑터를 불러 한다.

| 어댑터 | 동작 | 언제 |
|---|---|---|
| `log` (기본) | 보내지 않고 `sent`로 표시, 워커 로그에 한 줄 | 지금. 실제 메신저 계정에 접근할 수 없다 |
| `google-chat` | 구글 챗 스페이스에 게시 | 만들지 않는다. 고객 승인과 연결 방식이 정해진 뒤의 일이다 |

`OUTBOX_CHANNEL`로 고른다. 응답의 `notifications[].status`가 `pending`·`sent` 중 무엇이고 `channel`이 무엇인지로 실제로 나갔는지 알 수 있다.

### 5-3. 알림을 만드는 곳

| 동작 | 받는 사람 | 응답에 추가 |
|---|---|---|
| `POST /api/probation/targets/<id>/criteria/confirm` | 평가자 목록(`evaluators`) | `notifications: [{ id, recipient, status }]` |
| `POST /api/one-on-one/actions` | `owner` | 〃 |
| `POST /api/offboarding/report/deliver` | 리더 | 〃 |
| `POST /api/onboarding/remind` | 대상 입사자 | 〃 |

조회는 `GET /api/notifications?sourceRef=&status=` (최근 50건). 인사 기록의 열람 범위(데이터팩 `06` 2-1절)를 벗어난 사람은 `recipient`가 될 수 없게, 받는 사람은 항상 대상 기록에 적힌 평가자·담당 리더에서만 고른다.

## 6. 원온원 동기화

실제 노션에는 접근할 수 없고, 고객은 노션 API 키를 쓰지 않고 Claude에서 MCP로 읽는 방식을 쓴다(데이터팩 `06` 1절). 그래서 읽어 오는 부분을 인터페이스로 떼어 둔다.

```js
// server/sources/oneOnOne.js
{ name, async listRecords({ since }) → [{ id, date, leader, team, body, offRecord }] }
```

| 구현 | 내용 |
|---|---|
| `fixture` (지금) | 데이터팩 `04_1on1/`의 가공 기록을 읽는다 |
| `notion-mcp` (나중) | 승인된 연결로 노션 「1on1」 DB를 읽는다 |

`offRecord`가 참인 기록은 저장하지 않는다. 동기화는 `since` 이후 것만 읽고, `id`가 같은 기록은 덮어쓴다(여러 번 돌려도 결과가 같다).

## 7. 서버 역할 확인

로그인이 없어 서버는 누가 요청했는지 알 수 없다. 그래서 두 단계로 나눈다.

**1단계 (지금 만들 것) — 보낸 역할을 확인하고 기록한다.** 요청 헤더 `x-hr-role: hr | leader | newhire`를 읽는다.

| 경우 | 동작 |
|---|---|
| 헤더가 없음 | 통과(지금 화면이 보내지 않으므로). `acted_role`은 비워 둔다 |
| 헤더가 있고 그 동작에 허용된 역할 | 통과. 바뀐 기록에 `acted_role`, `acted_at`을 남긴다 |
| 헤더가 있고 허용되지 않은 역할 | `403 forbidden_role` |

| 동작 | 허용 역할 |
|---|---|
| 공고 수정, 이력서 등록, 분석 실행, 지원자 HR 검토 확정 | `hr` |
| 지원자 승인·보류, 수습 최종 판단 | `leader` |
| 평가 질문 재생성, 평가 기준 확정 | `hr` |
| 원온원 동기화, 후속 조치 등록 | `hr` |
| 후속 조치 상태 변경 | `hr` · `leader` |
| 오프보딩 보고서 저장·전달 | `hr` |
| 온보딩 답 등록, 리마인드 | `hr` |
| 온보딩 질문, 체크 | `hr` · `newhire` |

`HR_ROLE_ENFORCE=true`이면 헤더가 없는 요청도 `403`으로 막는다. 화면이 헤더를 보내게 된 뒤에 켠다.

이 단계는 **보안이 아니다.** 헤더는 누구나 바꿀 수 있다. 얻는 것은 화면 실수 방지와 «누가 어떤 역할로 눌렀는지» 기록이다.

**2단계 (범위 밖) — 인증.** 외부에 열거나 실제 구성원이 쓰려면 로그인(구글 워크스페이스 계정)과 구성원별 열람 범위(데이터팩 `06` 2-1절: 팀장은 자기 팀원, 본부장은 자기 본부)가 먼저 필요하다. 지금 데이터에는 구성원과 조직을 잇는 정보가 없어 설계하지 않는다.

## 8. 온보딩 데이터팩 반영

지금 체크리스트 20항목과 입사자 6명은 예시다. 데이터팩은 56항목(ON-01~ON-56)에 단계·담당·기한 규칙이 있고, 진행 기록 예시는 채다온 한 명이다.

### 8-1. 테이블 변경

| 테이블 | 추가 열 | 출처(양식 CSV 열) |
|---|---|---|
| `onboarding_checklist_items` | `phase`, `due_rule`, `owner`, `co_owner`, `condition`, `done_criteria`, `guide_doc` | 단계, 기준일, 담당, 함께, 조건, 완료 기준, 안내 문서 |
| `onboarding_checklist_progress` | `due_date`, `done_by`, `rechecked_at` | 기한, 처리한 사람, 다시 확인한 날 |
| `onboarding_hires` | `confirmed_at`(합격 확정일) | 기한 계산의 기준 |

`due_rule`은 양식의 글자를 그대로 둔다. `확정+2일`과 `D-7`·`D+0`·`D+89`(D = 입사일) 꼴은 서버가 입사자의 확정일·입사일로 `due_date`를 계산한다. 56개 가운데 44개가 이 꼴이다. `첫 주`·`3주 차`·`첫 정기 사무실 출근일`처럼 날짜 하나로 정해지지 않는 12개는 `due_date`를 비우고 가져오기 결과에 목록으로 알린다(추측해서 채우지 않는다).

### 8-2. 가져오기

`npm run seed:onboarding -- --datapack <폴더>` — `02_온보딩_체크리스트_양식.csv`로 항목 56개를, `03_온보딩_체크리스트_예시_채다온.csv`로 채다온의 진행 기록을 넣는다. 데이터팩은 저장소 밖(`../02…`)에만 있으므로 폴더를 인자로 받고, 없으면 지금의 예시 데이터를 그대로 쓴다. `-- --dry`로 넣을 행 수와 해석하지 못한 기한 규칙을 먼저 본다.

### 8-3. API 변경

| 경로 | 변경 |
|---|---|
| `GET /api/onboarding` | 항목에 `phase`, `owner`, `dueDate`, `overdue`를 더한다. 기존 필드는 그대로 |
| `POST /api/onboarding/checklist` | 본문에 `doneBy`(선택)를 받는다. 입사자 역할은 `owner`가 입사자인 항목만 체크할 수 있다(`403`) |
| `GET /api/onboarding/hires/<id>/checklist?owner=&phase=` | 새 경로. 담당·단계로 걸러 본다(HR용) |

56항목 가운데 입사자가 직접 하는 것은 일부이고 나머지는 인사·리더·총무 담당이다. 그래서 완료율을 둘로 나눠 낸다: `progress.self`(입사자 담당 항목), `progress.all`(전체). «독려 필요» 판단과 리마인드는 `self` 기준으로 바꾼다. 온보딩 화면은 이 브랜치 담당 범위라 API와 함께 고칠 수 있다.

### 8-4. 정기 실행 추가

| 이름 | 언제 | 하는 일 |
|---|---|---|
| `onboarding.due` | 평일 09:00 | 기한이 오늘이거나 지난 미완료 항목을 **담당별로 묶어** 알림 한 건씩(입사자·인사·리더·총무) |

3-3의 `onboarding.remind`는 입사자 본인에게만 가고, 이것은 입사자 아닌 담당자에게도 간다.

## 9. 화면 안내 (프런트 담당용 · 이 설계에서는 고치지 않음)

API만 넣어도 화면은 지금처럼 동작한다. 아래는 화면에서 바꾸면 좋아지는 것이고, 순서대로 효과가 크다.

| # | 화면 | 바꿀 것 | 쓰는 API |
|---|---|---|---|
| 1 | 채용·수습평가·원온원·오프보딩 | 하지 않은 일을 했다고 하는 토스트 문구. «분석을 완료했습니다» → «분석을 시작했습니다», «자동 마스킹됩니다»는 본문을 보낼 때만, «발송·공유·전달했습니다» → 응답의 `notifications[].status`에 맞춰 | 기존 응답의 `jobs`, `simulated`, `notifications` |
| 2 | 채용·수습평가·원온원 | 작업 진행 표시. 응답의 `job.id`로 `GET /api/jobs/<id>`를 2초마다 읽다가 `succeeded`면 화면 데이터를 다시 읽고, `failed`면 `error`를 보여 준다 | `GET /api/jobs/<id>` |
| 3 | 채용 | 이력서 업로드에서 파일 본문을 함께 보낸다(`files: [{ name, text }]`). 응답의 `masked[].report`로 무엇을 몇 건 가렸는지 보여 주고, 가린 본문을 고쳐 «가림 확인»을 누르는 자리를 둔다. PDF·DOCX는 화면에서 글자를 꺼내 보내야 한다 | `POST /api/recruiting/resumes`, 4-3의 세 경로 |
| 4 | 전체 | 쓰기 요청에 `x-hr-role` 헤더를 붙인다(`src/lib/api.js`의 `sendJson` 한 곳). `403 forbidden_role`은 토스트로 | 7절 |
| 5 | 원온원·오프보딩·수습평가 | 보낸 알림 목록(누구에게, 언제, 상태) | `GET /api/notifications?sourceRef=` |
| 6 | Overview 또는 설정 | 워커가 꺼져 있을 때 안내, 정기 실행 마지막 실행 시각 | `GET /api/cron` |

4번의 `src/lib/api.js`는 공용 파일이라 한 줄 추가로 끝나지만, 헤더를 붙이는 순간 역할이 맞지 않는 버튼은 `403`을 받는다. 화면 잠금과 7절의 표가 어긋나지 않는지 먼저 맞춰 본 뒤 넣는다.

## 10. 정한 것 (2026-11-30)

| # | 결정 | 내용 |
|---|---|---|
| 1 | 이력서 본문의 저장 위치 | **가린 본문과 원문 모두 Supabase에 저장한다.** 원문의 연락처·주소·주민번호는 AES-256-GCM으로 암호화한다. 키는 `.env.local`의 `AES_256_ENCRYPTION_KEY`(4-4) |
| 2 | 전 직장·학교 가리기 | HR 담당자의 «가림 확인»을 거친 이력서만 분석한다. 백엔드는 API만 만들고 버튼은 화면 작업으로 남긴다(4-3) |
| 3 | 이력서 본문 꺼내기 | API는 본문 텍스트만 받는다. 서버에 변환 라이브러리를 넣지 않는다 |
| 4 | 알림 보내기 | 기록만 남긴다(`log`). 실제 메신저 연결은 만들지 않는다 |
| 5 | 체크리스트 | 데이터팩 56항목으로 바꾼다. 진행 기록은 채다온만 실제 자료이고 나머지 입사자는 예시로 둔다 |

가정으로 남는 것: Supabase가 고객이 말한 «회사가 승인한 클라우드 환경»에 해당한다고 본다. 자료에는 적혀 있지 않으므로 결과물에 이 가정을 적는다.

## 11. 구현 위치와 순서

| 파일 | 내용 |
|---|---|
| `docs/supabase-onboarding.sql` 6절 | `hr_jobs`, `hr_outbox`, `hr_cron_runs`, `recruiting_resumes`(`masked_text`·`mask_report`·`mask_confirmed_at`·`mask_confirmed_role`·`candidate_id`·`raw_text`·`pii_enc`·`raw_enc`·`enc_key_id`), `hr_access_log`·`recruiting_candidates`(`analyzed_at`) 열 추가, 8-1의 온보딩 열 |
| `server/jobs/queue.js` | 등록·집기·끝내기·재시도 |
| `server/jobs/handlers/*.js` | 작업 종류별 처리 |
| `server/jobs/schedule.js` | 일정 정의와 회차 계산 |
| `server/masking.js` · `server/crypto.js` | 가림 규칙, AES-256-GCM 암호화·복호화·키 확인 |
| `server/llm.js` | LiteLLM 호출과 JSON 검증(온보딩 도우미의 호출부를 꺼내 함께 쓴다) |
| `server/outbox.js` · `server/sources/oneOnOne.js` | 알림, 면담 기록 읽기 |
| `server/roles.js` | 역할 확인(7절) |
| `scripts/seed-onboarding.mjs` | 데이터팩 가져오기(8절) |
| `scripts/worker.mjs` | `npm run worker`, `npm run job -- <이름>` |
| `server/api.js` | 2-5 · 3-4 · 5-3의 경로 |

| 순서 | 내용 | 끝나면 되는 것 |
|---|---|---|
| 1 | `hr_jobs` + 워커 + `probation.criteria` | 개인정보 입력이 없는 가장 쉬운 AI 작업으로 전체 경로 확인 |
| 2 | `hr_outbox` + `log` 어댑터 + 알림 4곳 | 알림 기록이 남는다 |
| 3 | 정기 실행 8개 | 리마인드·기한 확인이 스스로 돈다 |
| 4 | 역할 확인 1단계 | 역할이 틀린 요청을 거절하고 기록한다 |
| 5 | 가림 처리 + 이력서 본문 + `recruiting.analyze` | 채용 분석이 실제 초안을 낸다 |
| 6 | `one-on-one.sync`(fixture) + `one-on-one.analyze` | 원온원 분석이 기록에서 나온다 |
| 7 | 온보딩 데이터팩 반영 | 체크리스트가 고객 자료와 같아진다 |

모든 단계가 화면 파일을 고치지 않고 끝난다(7단계의 온보딩 화면만 예외로, 이 브랜치 담당 범위다).
