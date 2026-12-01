# HR AI Workspace — 실행 방법

HR 담당자와 현업 리더를 위한 HR 운영 워크스페이스(React)입니다. **모든 화면이 실제 서버 코드와 DB(Supabase)** 를 씁니다. 채용 적합성 분석·수습 평가 질문·원온원 요약은 버튼을 누르면 Claude가 초안을 만들고(처음 들어 있는 분석 결과는 예시 데이터입니다), 검토·판단은 사람이 합니다. 온보딩 도우미와 이 초안 생성은 로컬 AI 서비스를 씁니다.

화면·컴포넌트 규칙은 [SPEC.md](SPEC.md), 코드 구조는 [CLAUDE.md](CLAUDE.md), 데이터 입력 API는 [docs/api-design.md](docs/api-design.md), AI 작업·알림·정기 실행·개인정보 암호화는 [docs/jobs-design.md](docs/jobs-design.md)에 있습니다(9절에 요약).

## 1. 한눈에 보기

| 포트 | 무엇 | 실행 명령 | 없으면 |
|---|---|---|---|
| 19070 | 웹 앱 (Vite 개발 서버 + 온보딩 API) | `npm run dev` | 화면이 열리지 않음 |
| 19050 | 임베딩 서버 (BGE-M3) | `npm run embed` | 도우미가 키워드 검색만 씀. 답할 수 있는 질문도 HR에 넘기는 일이 늘어남 |
| 19060 | LiteLLM 게이트웨이 | `npm run litellm` | 도우미가 정리된 답 대신 규정 원문을 그대로 인용 |
| 19065 | Claude 로컬 브리지 | `npm run claude-local` | 위와 같음 (LiteLLM이 Claude를 부르지 못함) |
| — | 작업 처리기 (정기 실행) | `npm run worker` | 리마인드·기한 확인 같은 정기 실행이 돌지 않음. 버튼으로 시작한 AI 작업은 웹 앱이 직접 처리하므로 그대로 동작 |

온보딩 도우미의 호출 경로는 다음과 같습니다.

```
브라우저 → 웹 앱(19070) ─┬─ 임베딩(19050)                     규정 문단 검색
                         ├─ LiteLLM(19060) → 브리지(19065) → 로그인된 Claude Code → Claude   답변 문장
                         └─ Supabase                          제시질문 · 규정 색인 · 미답변 질문 · 진행률 · 질문 기록
```

모두 띄우지 않아도 화면은 동작합니다. 화면만 볼 때는 `npm run dev` 하나면 됩니다. 채용 분석·수습 질문 생성·원온원 요약이 실제로 초안을 내려면 19060과 19065가 떠 있어야 하고, 꺼져 있으면 그 작업은 실패로 남습니다(예시로 대신 채우지 않습니다).

## 2. 준비물

| 준비물 | 용도 | 확인 · 설치 |
|---|---|---|
| Node.js 20.12 이상 | 웹 앱, 브리지, 스크립트 | `node -v` |
| Python 3.9 이상 | LiteLLM | `python3 --version` |
| llama.cpp | 임베딩 서버 | `brew install llama.cpp` → `which llama-server` |
| BGE-M3 모델 파일 (약 605MB) | 임베딩 서버 | 아래 4-1 |
| Claude Code (로그인된 상태) | 답변 문장 | `claude --version` |
| Supabase 프로젝트 | 온보딩 데이터 저장 | 아래 3-2 · 3-3 |

## 3. 처음 한 번 하는 설정

### 3-1. 설치

```bash
npm install
```

### 3-2. 환경 변수 (`.env.local`)

`.env.example`을 `.env.local`로 복사해 값을 채웁니다. `.env.local`은 커밋되지 않습니다.

```bash
cp .env.example .env.local
```

꼭 필요한 것은 Supabase 두 줄뿐입니다.

```dotenv
SUPABASE_URL=https://<프로젝트>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<서버 전용 키: sb_secret_… 또는 service_role 키>
```

| 변수 | 필수 | 기본값 | 설명 |
|---|---|---|---|
| `SUPABASE_URL` | 예 | — | Supabase 프로젝트 주소 (Project Settings → API) |
| `SUPABASE_SERVICE_ROLE_KEY` | 예 | — | 서버 전용 키. 테이블에 RLS만 켜고 정책을 두지 않아 이 키로만 읽고 쓸 수 있습니다. anon·publishable 키로는 동작하지 않습니다 |
| `ONBOARDING_EMBED_URL` | 아니요 | `http://127.0.0.1:19050` | 임베딩 서버 주소 |
| `ONBOARDING_LITELLM_URL` | 아니요 | `http://127.0.0.1:19060` | LiteLLM 게이트웨이 주소 |
| `ONBOARDING_LITELLM_KEY` | 아니요 | 없음 | 게이트웨이에 master key를 걸었을 때만 |
| `ONBOARDING_LLM_MODEL` | 아니요 | 게이트웨이의 첫 모델(`hr-onboarding`) | 도우미가 쓸 모델 이름 (4-3의 표) |
| `ONBOARDING_DATAPACK_DIR` | 아니요 | `../02.인터뷰후요청자료-FF_HR과제_데이터팩_20261125/02_온보딩` | 규정 색인이 읽을 데이터팩 폴더 |
| `ANTHROPIC_API_KEY` | 아니요 | 없음 | `hr-onboarding-api` 모델을 쓸 때만 필요. 넣어 두어도 기본 모델은 로컬 브리지를 씁니다 |
| `AES_256_ENCRYPTION_KEY` | 이력서 본문을 저장할 때 | 없음 | 이력서 원문의 연락처·주소·주민번호를 암호화하는 키. 16진수 64자(32바이트). 없으면 본문 저장을 거절합니다(평문으로 저장하지 않음) |
| `AES_256_ENCRYPTION_KEY_PREV` | 아니요 | 없음 | 키를 바꿀 때만. 옛 키를 여기에 두고 `npm run job -- crypto.rotate` |
| `HR_ROLE_ENFORCE` | 아니요 | 꺼짐 | `true`면 `x-hr-role` 헤더가 없는 쓰기 요청을 거절합니다. 화면이 헤더를 보내게 된 뒤에 켭니다 |
| `ONBOARDING_HIRE_ID` | 아니요 | `H-01` | 입사자 화면이 보여 줄 입사자 (로그인이 없어 고정). 데이터팩을 넣었으면 `E-15`(채다온) |
| `ONBOARDING_CHECKLIST` | 아니요 | 예시 20항목 | `datapack`이면 **빈** 저장소에 데이터팩 56항목을 넣습니다. 이미 예시가 들어 있으면 `npm run seed:onboarding` |
| `ONEONONE_DATAPACK_DIR` | 아니요 | `../02…/04_1on1/05_면담기록` | 원온원 동기화가 읽을 면담 기록 폴더 |

암호화 키는 다음 명령으로 만듭니다. 출력된 값을 `.env.local`에 넣고, **저장소 밖에 따로 백업**해 둡니다. 키를 잃으면 암호화해 둔 값을 되살릴 수 없습니다. 같은 Supabase를 쓰는 팀원은 같은 키를 써야 하므로 메신저 공개 채널이 아닌 안전한 경로로 전달합니다.

```bash
openssl rand -hex 32
```

지켜야 할 것:

- 변수 이름에 **`VITE_`를 붙이지 않습니다.** 붙이면 값이 브라우저 번들에 들어갑니다. 위 변수는 모두 서버 측(Vite 미들웨어, `scripts/`, `services/`)에서만 읽습니다.
- 값을 바꾼 뒤에는 `npm run dev`를 다시 띄웁니다.

서비스 실행 스크립트가 읽는 변수는 실행할 때 앞에 붙여 씁니다(예: `PORT=19051 npm run embed`).

| 서비스 | 변수 | 기본값 |
|---|---|---|
| 임베딩 | `HOST` · `PORT` · `CTX` · `MODEL` | `127.0.0.1` · `19050` · `8192` · `models/bge-m3-Q8_0.gguf` |
| LiteLLM | `LITELLM_PORT` · `PYTHON` | `19060` · `python3` |
| Claude 브리지 | `CLAUDE_LOCAL_PORT` · `CLAUDE_BIN` · `CLAUDE_LOCAL_EFFORT` · `CLAUDE_LOCAL_TIMEOUT_MS` | `19065` · `claude` · `low` · `60000` |

포트를 바꾸면 `ONBOARDING_EMBED_URL`·`ONBOARDING_LITELLM_URL`과 `services/litellm/config.yaml`의 `api_base`도 함께 맞춥니다.

### 3-3. Supabase 테이블 (SQL)

Supabase 대시보드의 SQL Editor에 아래 SQL 전체를 붙여 넣고 한 번 실행합니다. 여러 번 실행해도 안전합니다. 같은 내용이 [docs/supabase-onboarding.sql](docs/supabase-onboarding.sql)에 있고, 그 파일이 원본입니다.

```bash
pbcopy < docs/supabase-onboarding.sql   # 파일에서 바로 클립보드로 복사 (macOS)
```

만들어지는 것:

| 테이블 | 내용 |
|---|---|
| `onboarding_suggestions` | 도우미 제시질문 |
| `onboarding_kb_chunks` | 규정 문단과 BGE-M3 임베딩(1024차원). HR이 등록한 답도 여기에 들어갑니다 |
| `onboarding_hires` · `onboarding_checklist_items` · `onboarding_checklist_progress` | 입사자, 체크리스트 항목, 입사자별 체크 상태 |
| `onboarding_questions` | 도우미가 답하지 못해 HR에 넘긴 질문과 HR의 답 |
| `onboarding_chat_log` | 도우미에 들어온 질문 기록 (자주 묻는 질문 순위의 원천) |
| `hr_work_items` | Overview의 업무 항목. 지표 4개와 대기 목록이 이 테이블에서 계산됩니다 |
| `recruiting_jobs` · `recruiting_resumes` · `recruiting_candidates` | 채용: 공고(JD), 이력서 파일 이름, 지원자와 AI 분석·HR 메모·리더 판단 |
| `probation_targets` · `probation_past_records` | 수습평가: 대상자(평가 기준·결과·리더 판단), 과거 평가 기록 |
| `one_on_one_records` · `one_on_one_actions` | 원온원: 면담 기록, 후속 조치 |
| `offboarding_interviews` · `offboarding_tasks` | 오프보딩: 퇴사 인터뷰 기록, 리더 전달 과제 |
| `hr_mission_insights` | 원온원·오프보딩 화면에 한 덩어리로 나오는 값(AI 분석 묶음, 연동 상태, 조직 개선 보고서) |
| `hr_jobs` | AI 초안 생성처럼 오래 걸리는 작업의 대기열과 결과 |
| `hr_outbox` | 사람에게 보낼 알림 (지금은 보내지 않고 기록만) |
| `hr_cron_runs` | 정기 실행 기록과 워커 생존 표시 |
| `recruiting_resume_bodies` | 이력서 가린 본문과, 암호화한 원문 |
| `hr_audit_log` | 역할 헤더가 붙은 요청, 원문 열람, 지원자 단계 변경 기록 |

`vector` 확장과 벡터 검색 함수 `match_onboarding_kb`도 함께 만들어집니다.

<details>
<summary>SQL 전체 보기</summary>

```sql
-- 온보딩 챗봇용 Supabase 테이블. Supabase SQL Editor 에서 한 번 실행한다 (다시 실행해도 안전).
-- 실행 뒤: npm run seed:suggestions (제시질문 올리기) → npm run index:onboarding (규정 색인)
-- 서버만 service_role 키(sb_secret_…)로 읽고 쓴다. RLS 를 켜고 정책을 만들지 않으므로 anon · authenticated 키로는 접근할 수 없다.

-- ── 1. 제시질문 ────────────────────────────────────────────────────────────
create table if not exists public.onboarding_suggestions (
  id          text primary key,
  question    text not null,
  category    text,
  source      text,                               -- 답의 근거가 있는 데이터팩 파일 · 절
  sort_order  integer not null default 0,         -- 작은 수부터 보여 준다
  active      boolean not null default true,      -- false 면 화면에 내지 않는다
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists onboarding_suggestions_active_order_idx
  on public.onboarding_suggestions (sort_order) where active;

alter table public.onboarding_suggestions enable row level security;
grant select, insert, update, delete on public.onboarding_suggestions to service_role;

-- ── 2. 규정 색인 (문단 + BGE-M3 임베딩 1024차원) ─────────────────────────────
create extension if not exists vector with schema extensions;

create table if not exists public.onboarding_kb_chunks (
  id             text primary key,                -- <파일>#<절>[.<소절>]
  file           text not null,                   -- 02_온보딩/ 기준 경로
  doc_title      text not null,
  section        text not null,
  content        text not null,
  content_hash   text not null,                   -- 바뀐 문단만 다시 임베딩한다
  last_modified  date,                            -- 규정 페이지의 최종 수정일
  notes          jsonb,                           -- { conflict, pending_change } — 08_개정이력.md 4절 · 6절
  embedding      extensions.vector(1024),         -- 길이 1로 정규화. null 이면 아직 색인 전 (답에 쓰지 않는다)
  embed_model    text,
  indexed_at     timestamptz
);
create index if not exists onboarding_kb_chunks_file_idx on public.onboarding_kb_chunks (file);
create index if not exists onboarding_kb_chunks_embedding_idx
  on public.onboarding_kb_chunks using hnsw (embedding extensions.vector_cosine_ops);

alter table public.onboarding_kb_chunks enable row level security;
grant select, insert, update, delete on public.onboarding_kb_chunks to service_role;

-- 벡터 검색: POST /rest/v1/rpc/match_onboarding_kb { "query_embedding": "[…]", "match_count": 8 }
create or replace function public.match_onboarding_kb(query_embedding extensions.vector(1024), match_count integer default 8)
returns table (id text, file text, doc_title text, section text, content text, last_modified date, notes jsonb, similarity double precision)
language sql stable
set search_path = public, extensions
as $$
  select c.id, c.file, c.doc_title, c.section, c.content, c.last_modified, c.notes,
         1 - (c.embedding <=> query_embedding) as similarity
  from public.onboarding_kb_chunks c
  where c.embedding is not null
  order by c.embedding <=> query_embedding
  limit match_count;
$$;
revoke execute on function public.match_onboarding_kb(extensions.vector, integer) from public, anon, authenticated;
grant execute on function public.match_onboarding_kb(extensions.vector, integer) to service_role;

-- ── 3. HR 전용 화면 (미답변 질문 · 입사자별 진행률 · 자주 묻는 질문) ─────────────
-- 입사자 · 체크리스트 항목이 비어 있으면 서버가 처음 읽을 때 예시 데이터(server/data/onboardingSeed.js)를 넣는다.
create table if not exists public.onboarding_hires (
  id           text primary key,
  name         text not null,
  team         text not null,                     -- '팀 · 직무'
  start_date   date not null,
  reminded_at  timestamptz,                       -- 마지막으로 리마인드 대상으로 기록한 때
  sort_order   integer not null default 0
);

create table if not exists public.onboarding_checklist_items (
  id          text primary key,
  label       text not null,
  sort_order  integer not null default 0
);

create table if not exists public.onboarding_checklist_progress (
  id          text primary key,                   -- <hire_id>:<item_id>
  hire_id     text not null references public.onboarding_hires (id) on delete cascade,
  item_id     text not null references public.onboarding_checklist_items (id) on delete cascade,
  done        boolean not null default false,
  updated_at  timestamptz not null default now()
);
create index if not exists onboarding_checklist_progress_hire_idx on public.onboarding_checklist_progress (hire_id);

-- 챗봇이 답하지 못해 (또는 문서끼리 달라) HR 에 넘긴 질문과 HR 의 공식 답변
create table if not exists public.onboarding_questions (
  id                text primary key,
  text              text not null,
  hire_id           text,
  asker             text,
  asker_meta        text,
  asked_at          date not null default current_date,
  reason            text,
  status            text not null default 'pending' check (status in ('pending', 'answered')),
  ai_draft          jsonb,                        -- { basis, text } 챗봇이 찾은 근거 (없으면 null)
  suggested_source  text,
  answer            text,
  source            text,
  scope             text check (scope in ('all', 'single')),
  answered_at       date,
  created_at        timestamptz not null default now()
);
create index if not exists onboarding_questions_status_idx on public.onboarding_questions (status, created_at desc);

-- 도우미에 들어온 질문 기록 (자주 묻는 질문 순위의 원천)
create table if not exists public.onboarding_chat_log (
  id            text primary key,
  hire_id       text,
  question      text not null,
  kind          text not null,                    -- answer | none
  mode          text,                             -- llm | quote
  chunk_id      text,                             -- 답의 첫 근거 문단
  category      text,
  source_label  text,
  escalated     boolean not null default false,
  question_id   text,
  created_at    timestamptz not null default now()
);
create index if not exists onboarding_chat_log_created_idx on public.onboarding_chat_log (created_at desc);

alter table public.onboarding_hires enable row level security;
alter table public.onboarding_checklist_items enable row level security;
alter table public.onboarding_checklist_progress enable row level security;
alter table public.onboarding_questions enable row level security;
alter table public.onboarding_chat_log enable row level security;
grant select, insert, update, delete on
  public.onboarding_hires, public.onboarding_checklist_items, public.onboarding_checklist_progress,
  public.onboarding_questions, public.onboarding_chat_log
  to service_role;

-- ── 4. Overview (통합 HR AI 운영 현황) — 업무 항목 ───────────────────────────
-- AI 가 초안 · 분석을 만든 뒤 사람이 검토 · 판단해야 하는 일 한 건이 한 행이다. 화면의 지표 4개는 이 테이블을 센 값이다.
-- 비어 있으면 서버가 처음 읽을 때 데모용 128건(server/data/overviewSeed.js)을 오늘 날짜 기준으로 넣는다.
-- 다시 만들려면: npm run seed:overview -- --reset
create table if not exists public.hr_work_items (
  id               text primary key,
  mission          text not null check (mission in ('recruiting', 'onboarding', 'probation', 'one-on-one', 'offboarding')),
  stage            text not null default 'hr_review' check (stage in ('hr_review', 'leader_decision', 'done')),
  subject          text not null,                 -- 대상 / 안건
  detail           text,
  ai_status        text,                          -- 'AI 분석 완료' 같은 표시 문구
  decision_label   text,                          -- 필요한 의사결정 문구
  action_label     text,                          -- 바로가기 문구
  path             text,                          -- 눌렀을 때 갈 앱 안의 경로
  due_date         date not null,                 -- 검토 기한
  ai_generated_at  timestamptz not null default now(),  -- AI 가 초안 · 분석을 만든 때
  completed_at     timestamptz,                   -- done 으로 바뀐 때
  source_ref       text                           -- 짝이 되는 원본 기록 (예: onboarding_questions:<id>)
);
create index if not exists hr_work_items_stage_due_idx on public.hr_work_items (stage, due_date);
create index if not exists hr_work_items_mission_idx on public.hr_work_items (mission);
create index if not exists hr_work_items_ai_generated_idx on public.hr_work_items (ai_generated_at desc);

alter table public.hr_work_items enable row level security;
grant select, insert, update, delete on public.hr_work_items to service_role;

-- ── 5. 채용 · 수습평가 · 원온원 · 오프보딩 화면 ───────────────────────────────
-- 화면이 보여 주고 바꾸는 기록. 채용 지원자 테이블이 비어 있으면 서버가 처음 읽을 때 예시 데이터(server/data/missions/)를 넣는다.
-- 다시 만들려면: npm run seed:missions -- --reset
-- 열 이름은 API 필드 이름을 snake_case 로 바꾼 것이다 (server/missionService.js). 묶음 값(분석 결과 · 상태 표시)은 jsonb.
create table if not exists public.recruiting_jobs (
  id            text primary key,
  title         text not null,
  file          text,                             -- JD 파일 이름
  requirements  text not null default '',         -- 핵심 자격 요건 (화면에서 고친다)
  sort_order    integer not null default 0
);

create table if not exists public.recruiting_resumes (
  id          text primary key,
  file_name   text not null,                      -- 파일 이름만 기록한다 (파일 내용은 올리지 않는다)
  created_at  timestamptz not null default now(),
  sort_order  integer not null default 0
);

create table if not exists public.recruiting_candidates (
  id            text primary key,
  job_id        text references public.recruiting_jobs (id) on delete set null,
  name          text not null,
  summary       text,
  score         integer,                          -- AI 가 낸 JD 적합도 (참고 값)
  status        text not null default 'HR_REVIEW'
                check (status in ('HR_REVIEW', 'REVISION_REQUESTED', 'LEADER_APPROVAL', 'APPROVED', 'ON_HOLD')),
  status_label  text,                             -- 기본 상태 문구 대신 보여 줄 문구
  analysis      jsonb,                            -- { generatedAt, requirements: [{ title, evidence, result }], questions: [] }
  hr_note       text not null default '',
  leader_note   text not null default '',
  leader_name   text,
  decided_at    timestamptz,                      -- 리더가 승인 · 보류한 때
  sort_order    integer not null default 0
);
create index if not exists recruiting_candidates_status_idx on public.recruiting_candidates (status);

create table if not exists public.probation_past_records (
  id          text primary key,
  position    text not null,
  title       text not null,
  summary     text,
  sort_order  integer not null default 0
);

create table if not exists public.probation_targets (
  id           text primary key,
  name         text not null,
  position     text not null,
  team         text,
  joined_at    date,
  dday         text,                              -- 'D-6 종료' 같은 표시 문구
  status       jsonb,                             -- { label, tone }
  evaluators   text,
  leader_name  text,
  responses    jsonb,                             -- { done, total }
  criteria     jsonb,                             -- { generatedAt, confirmed, items: [{ title, question }] }
  results      jsonb,                             -- { average, generatedAt, summary, rows: [] } — 응답 수집 전이면 null
  decision     jsonb,                             -- { status: pending | approved | extended, note, decidedBy, decidedAt }
  sort_order   integer not null default 0
);

create table if not exists public.one_on_one_records (
  id            text primary key,
  title         text not null,
  date          date,
  tags          jsonb,
  status        jsonb,                            -- { label, tone }
  summary       text,
  ai_questions  jsonb,
  generated_at  timestamptz,
  sort_order    integer not null default 0
);

create table if not exists public.one_on_one_actions (
  id          text primary key,
  title       text not null,
  owner       text not null,
  due         date not null,
  status      text not null default 'planned' check (status in ('planned', 'doing', 'done')),
  record_id   text,                               -- 등록할 때 보고 있던 면담 기록
  sort_order  integer not null default 0
);

create table if not exists public.offboarding_interviews (
  id          text primary key,
  org         text,
  tenure      text,
  date        date,
  category    text,                               -- AI 가 분류한 사유
  summary     text,
  sort_order  integer not null default 0
);

create table if not exists public.offboarding_tasks (
  id          text primary key,
  title       text not null,
  target      text,
  due         date,
  done_at     date,
  status      jsonb,                              -- { label, tone }
  sort_order  integer not null default 0
);

-- 화면에 한 덩어리로 나오는 값: AI 분석 결과 묶음, 연동 상태, 보고서 (id = '<미션>:<이름>')
create table if not exists public.hr_mission_insights (
  id          text primary key,
  mission     text not null,
  data        jsonb not null,
  updated_at  timestamptz not null default now()
);

alter table public.recruiting_jobs enable row level security;
alter table public.recruiting_resumes enable row level security;
alter table public.recruiting_candidates enable row level security;
alter table public.probation_past_records enable row level security;
alter table public.probation_targets enable row level security;
alter table public.one_on_one_records enable row level security;
alter table public.one_on_one_actions enable row level security;
alter table public.offboarding_interviews enable row level security;
alter table public.offboarding_tasks enable row level security;
alter table public.hr_mission_insights enable row level security;
grant select, insert, update, delete on
  public.recruiting_jobs, public.recruiting_resumes, public.recruiting_candidates,
  public.probation_past_records, public.probation_targets,
  public.one_on_one_records, public.one_on_one_actions,
  public.offboarding_interviews, public.offboarding_tasks, public.hr_mission_insights
  to service_role;

-- ── 6. 백엔드 작업 · 알림 · 정기 실행 · 이력서 본문 · 감사 기록 ─────────────────────
-- 설계: docs/jobs-design.md. 화면 테이블(5절)과 따로 묶여 있어, 이 절을 실행하기 전에도 화면 저장은 그대로 동작한다.

-- 오래 걸리는 일(Claude 호출 등)을 등록해 두고 뒤에서 처리한다
create table if not exists public.hr_jobs (
  id            text primary key,                  -- job-<8자>
  type          text not null,                     -- probation.criteria · recruiting.analyze · one-on-one.sync · one-on-one.analyze
  status        text not null default 'queued'
                check (status in ('queued', 'running', 'succeeded', 'failed', 'canceled')),
  target_ref    text,                              -- 대상 기록 '<테이블>:<id>'
  dedupe_key    text not null,                     -- '<type>:<target_ref>'
  payload       jsonb not null default '{}',       -- 대상 id · 옵션만. 본문이나 개인정보는 넣지 않는다
  result        jsonb,                             -- 요약(만든 항목 수 등). AI 가 쓴 내용은 대상 테이블에 저장한다
  error         text,
  attempts      integer not null default 0,
  run_after     timestamptz not null default now(),
  requested_by  text,
  model         text,
  created_at    timestamptz not null default now(),
  started_at    timestamptz,
  finished_at   timestamptz
);
-- 같은 대상에 같은 작업이 겹쳐 돌지 않게 한다
create unique index if not exists hr_jobs_active_dedupe_idx
  on public.hr_jobs (dedupe_key) where status in ('queued', 'running');
create index if not exists hr_jobs_status_idx on public.hr_jobs (status, run_after);
create index if not exists hr_jobs_created_idx on public.hr_jobs (created_at desc);

-- 사람에게 보낼 알림. 먼저 쌓고, 보내는 방법(channel)은 갈아 끼운다
create table if not exists public.hr_outbox (
  id          text primary key,                    -- nt-<8자>
  kind        text not null,                       -- probation.request · one-on-one.action · offboarding.report · onboarding.remind …
  recipient   text not null,
  title       text not null,
  body        text not null default '',            -- 링크와 요지만. 평가 · 면담 내용은 넣지 않는다
  source_ref  text,
  status      text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'skipped')),
  channel     text,
  dedupe_key  text not null unique,                -- '<kind>:<source_ref>:<recipient>:<날짜>' 같은 알림이 하루에 두 번 가지 않게
  error       text,
  created_at  timestamptz not null default now(),
  sent_at     timestamptz
);
create index if not exists hr_outbox_status_idx on public.hr_outbox (status, created_at);
create index if not exists hr_outbox_source_idx on public.hr_outbox (source_ref);

-- 정기 실행 기록. id = '<name>@<slot>' 이라 같은 회차가 두 번 돌지 않는다. 'worker.heartbeat' 행은 워커 생존 표시
create table if not exists public.hr_cron_runs (
  id           text primary key,
  name         text not null,
  slot         text not null,
  status       text not null default 'running' check (status in ('running', 'succeeded', 'failed')),
  summary      jsonb,
  started_at   timestamptz not null default now(),
  finished_at  timestamptz
);
create index if not exists hr_cron_runs_name_idx on public.hr_cron_runs (name, started_at desc);

-- 이력서 본문 (id = recruiting_resumes.id). AI 에는 masked_text 만 들어간다.
-- 원문의 연락처 · 주소 · 주민번호는 AES-256-GCM 암호문으로만 저장한다 (키: .env.local 의 AES_256_ENCRYPTION_KEY)
create table if not exists public.recruiting_resume_bodies (
  id                   text primary key,
  candidate_id         text,
  job_id               text,
  alias                text,                       -- 지원자-<공고>-<순번>
  masked_text          text not null,              -- 가린 본문 (AI 입력용)
  mask_report          jsonb not null default '{}',-- 가린 항목별 개수
  mask_confirmed_at    timestamptz,                -- HR 담당자가 가림을 확인한 때. 확인된 것만 분석한다
  mask_confirmed_role  text,
  raw_text             text,                       -- 원문에서 개인정보 자리를 ⟦PII:n⟧ 으로 바꾼 본문. 가림 확인 뒤에 채운다
  pii_enc              jsonb,                      -- [{ n, kind, value: '<암호문>' }]
  raw_enc              text,                       -- 원문 전체의 암호문
  enc_key_id           text,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now()
);
create index if not exists recruiting_resume_bodies_candidate_idx on public.recruiting_resume_bodies (candidate_id);

-- 누가 어떤 역할로 무엇을 했는지 (역할 헤더 기록, 원문 열람, 검토 단계 변경)
create table if not exists public.hr_audit_log (
  id            text primary key,
  resource_ref  text not null,
  action        text not null,
  role          text,
  detail        jsonb,
  at            timestamptz not null default now()
);
create index if not exists hr_audit_log_resource_idx on public.hr_audit_log (resource_ref, at desc);

alter table public.hr_jobs enable row level security;
alter table public.hr_outbox enable row level security;
alter table public.hr_cron_runs enable row level security;
alter table public.recruiting_resume_bodies enable row level security;
alter table public.hr_audit_log enable row level security;
grant select, insert, update, delete on
  public.hr_jobs, public.hr_outbox, public.hr_cron_runs,
  public.recruiting_resume_bodies, public.hr_audit_log
  to service_role;

-- ── 7. 온보딩 체크리스트 — 데이터팩 반영에 쓰는 열 ──────────────────────────────
-- npm run seed:onboarding -- --datapack <폴더> 로 데이터팩의 56항목을 넣을 때 쓴다. 넣기 전에는 비어 있고 서버가 쓰지 않는다.
alter table public.onboarding_checklist_items
  add column if not exists phase          text,    -- 단계 (합격 확정 직후 · 입사 전 · 입사 당일 …)
  add column if not exists due_rule       text,    -- 기준일 원문 (확정+2일 · D-7 · D+0 · 첫 주 …)
  add column if not exists owner          text,    -- 담당 (입사자 · 인사 · 리더 · 총무 …)
  add column if not exists co_owner       text,
  add column if not exists condition      text,
  add column if not exists done_criteria  text,
  add column if not exists guide_doc      text;
alter table public.onboarding_checklist_progress
  add column if not exists due_date       date,
  add column if not exists done_by        text,
  add column if not exists rechecked_at   date;
alter table public.onboarding_hires
  add column if not exists confirmed_at   date;    -- 합격 확정일 (기한 계산 기준)

-- ── 8. 수습평가 화면의 진행 기록 ──────────────────────────────────────────────
-- 화면(src/features/probation)이 만든 평가 기록 한 건을 통째로 둔다 (기준 · 평가자 · 응답 · 결정 이력). server/probationReviews.js
-- 다른 테이블과 따로 묶여 있어, 이 절을 실행하기 전에는 이 기록만 서버 메모리에 있고 나머지 저장은 그대로 동작한다.
create table if not exists public.probation_reviews (
  id            text primary key,                  -- 화면의 평가 대상 id
  data          jsonb not null,                    -- 평가 기록 전체
  updated_role  text,                              -- 저장한 역할 (x-hr-role, 없으면 null)
  updated_at    timestamptz not null default now()
);
alter table public.probation_reviews enable row level security;
grant select, insert, update, delete on public.probation_reviews to service_role;
```

</details>

실행한 뒤 제시질문을 올립니다.

```bash
npm run seed:suggestions
```

입사자·체크리스트 예시 데이터, Overview 데모 데이터(업무 항목 128건), 채용·수습평가·원온원·오프보딩 화면의 예시 데이터는 웹 앱이 처음 뜰 때 테이블이 비어 있으면 자동으로 들어갑니다. 미션 화면 네 개를 처음 상태로 되돌리려면 `npm run seed:missions -- --reset`을 실행합니다.

Overview 지표는 날짜를 따라 움직입니다(기한, 최근 7일, 최근 30일). 시연 당일에 아래 명령으로 14건 · 7건 · 128건 · 92%로 다시 맞춥니다. 업무 항목을 모두 지우고 다시 넣습니다.

```bash
npm run seed:overview -- --reset
```

### 3-4. 규정 색인

임베딩 서버(19050)를 먼저 띄운 뒤 실행합니다. 데이터팩의 사내 규정 8개 파일을 문단으로 나눠 Supabase에 올립니다.

```bash
npm run index:onboarding
```

데이터팩 폴더는 기본으로 `../02.인터뷰후요청자료-FF_HR과제_데이터팩_20261125/02_온보딩`을 찾습니다. 다른 위치에 있으면 `.env.local`의 `ONBOARDING_DATAPACK_DIR`로 지정합니다.

## 4. 서비스 띄우기

터미널을 네 개 열어 각각 실행합니다. 순서는 상관없습니다.

### 4-1. 임베딩 서버 (19050)

```bash
npm run embed
npm run embed:test     # 다른 터미널에서 확인: dim=1024 가 나오면 정상
```

모델 파일이 `services/embedding/models/bge-m3-Q8_0.gguf`에 있어야 합니다. 없으면 실행할 때 방법을 안내합니다.

```bash
# 이미 받아 둔 파일이 있을 때
ln -s /경로/bge-m3-Q8_0.gguf services/embedding/models/

# 새로 받을 때
pip install -U huggingface_hub
hf download gpustack/bge-m3-GGUF bge-m3-Q8_0.gguf --local-dir services/embedding/models
```

### 4-2. Claude 로컬 브리지 (19065)

이 PC에 로그인된 Claude Code를 거쳐 Claude를 부릅니다. API 키가 필요 없습니다.

```bash
npm run claude-local
```

### 4-3. LiteLLM 게이트웨이 (19060)

처음 실행하면 `services/litellm/.venv`를 만들고 LiteLLM을 설치하느라 몇 분 걸립니다.

```bash
npm run litellm
```

| 모델 이름 | 연결 | 비고 |
|---|---|---|
| `hr-onboarding` | 로컬 브리지 → Claude Sonnet | 기본값. API 키 불필요 |
| `hr-onboarding-haiku` | 로컬 브리지 → Claude Haiku | 더 빠름 |
| `hr-onboarding-api` | Anthropic API 직접 호출 | `.env.local`에 `ANTHROPIC_API_KEY` 필요 |
| `hr-mock` | 실제 모델을 부르지 않음 | 경로 확인용 |

다른 모델을 쓰려면 `.env.local`에 `ONBOARDING_LLM_MODEL=hr-onboarding-haiku`처럼 적고 웹 앱을 다시 띄웁니다.

### 4-4. 웹 앱 (19070)

```bash
npm run dev
```

브라우저에서 엽니다.

- 전체: http://localhost:19070/
- 온보딩: http://localhost:19070/onboarding

## 5. 동작 확인

```bash
curl -s http://127.0.0.1:19050/health                 # {"status":"ok"}
curl -s http://127.0.0.1:19065/health                 # {"status":"ok"}
curl -s http://127.0.0.1:19060/v1/models              # hr-onboarding 등 모델 목록
curl -s http://localhost:19070/api/onboarding | head -c 80   # "store":"supabase" 로 시작하면 DB 연결됨
```

`"store":"memory"`가 나오면 Supabase를 읽지 못해 예시 데이터로 동작 중인 것입니다. 같은 응답의 `storeReason`에 이유가 적혀 있습니다.

도우미의 판단을 질문 31개로 한꺼번에 확인할 수 있습니다.

```bash
npm run eval:onboarding            # 검색과 「답함 / HR에 넘김」 판단만 (LLM 호출 없음)
npm run eval:onboarding -- --llm   # LiteLLM → Claude까지 포함 (2~3분)
```

화면에서는 온보딩 도우미에 «휴가는 어떻게 신청하나요?»를 물은 뒤 «어느 채널에서 신청하나요?»를 이어서 물어봅니다. 말풍선 라벨이 «AI 답변»이고 «규정 원문 보기» 버튼이 보이면 전체 경로가 동작하는 것입니다. 라벨이 «규정 원문 안내»이면 LiteLLM이나 브리지가 떠 있지 않은 것입니다.

## 6. 명령 모음

| 명령 | 하는 일 |
|---|---|
| `npm run dev` | 웹 앱 개발 서버 (19070) |
| `npm run build` / `npm run preview` | 빌드 / 빌드 결과 확인 (19070) |
| `npm run embed` / `npm run embed:test` | 임베딩 서버 실행 / 확인 |
| `npm run claude-local` | Claude 로컬 브리지 실행 |
| `npm run litellm` | LiteLLM 게이트웨이 실행 |
| `npm run seed:overview` | Overview 데모 데이터 넣기 (`-- --reset` 모두 지우고 다시, `-- --dry` 미리 보기) |
| `npm run seed:onboarding` | 온보딩 체크리스트를 데이터팩 56항목으로 바꿈 (`-- --datapack [폴더]`, `-- --dry` 미리 보기). **기존 체크 기록을 지웁니다** |
| `npm run worker` | 작업 처리기 — 정기 실행과 대기 중인 작업 처리 |
| `npm run job -- <이름>` | 정기 실행 하나를 지금 한 번 (예: `onboarding.remind`). 이름 없이 쓰면 대기 중인 작업만 처리 |
| `npm test` | 자동 테스트 (가림·암호화·작업 대기열·정기 실행) |
| `npm run seed:missions` | 채용·수습평가·원온원·오프보딩 예시 데이터 넣기 (`-- --reset` 네 화면 기록을 지우고 다시, `-- --dry` 미리 보기) |
| `npm run seed:suggestions` | 제시질문을 Supabase에 올림 (`-- --dry`로 미리 보기) |
| `npm run index:onboarding` | 규정을 색인해 Supabase에 올림 (`-- --dry` 미리 보기, `-- --full` 전부 다시) |
| `npm run eval:onboarding` | 도우미 평가 질문 세트 (`-- --llm`이면 Claude 포함) |

## 7. 문제가 생기면

| 증상 | 확인할 것 |
|---|---|
| `npm run dev`가 포트 오류로 멈춤 | 19070을 쓰는 프로세스가 있음: `lsof -nP -iTCP:19070 -sTCP:LISTEN` |
| 제시질문이 Supabase가 아닌 내장 목록에서 나옴 | `curl -s http://localhost:19070/api/onboarding/suggestions`의 `store`와 `error` 확인. `.env.local` 값, `npm run seed:suggestions` 실행 여부 |
| Overview 숫자가 14 · 7 · 128 · 92%가 아님 | 날짜가 지나 범위가 움직였거나 항목이 추가된 것. `npm run seed:overview -- --reset` |
| AI 분석 버튼을 눌러도 결과가 그대로 | 작업은 몇 초 뒤에 끝나고 화면에 다시 들어와야 보임. `curl -s 'http://localhost:19070/api/jobs?status=failed'`로 실패 이유 확인. LiteLLM(19060)·브리지(19065)가 떠 있는지 |
| 이력서 본문 저장이 `503 encryption_unavailable` | `.env.local`의 `AES_256_ENCRYPTION_KEY`가 16진수 64자인지. 고친 뒤 `npm run dev` 다시 |
| 작업·알림 기록이 서버를 다시 띄우면 사라짐 | SQL 6절을 아직 실행하지 않은 것. `curl -s http://localhost:19070/api/cron`의 `worker.store`가 `memory` |
| `"store":"memory"` | SQL을 끝까지 실행했는지, `.env.local`의 키가 맞는지. 고친 뒤 30초 안에 자동으로 전환됨 |
| 답할 수 있는 질문인데 «HR 담당자 전달됨» | 임베딩 서버(19050)가 떠 있는지, `npm run index:onboarding`을 실행했는지 |
| 답이 길고 원문 그대로 나옴 («규정 원문 안내») | 브리지(19065)와 LiteLLM(19060)이 둘 다 떠 있는지 |
| 브리지가 `claude CLI 실패`를 냄 | 터미널에서 `claude -p "안녕"`이 동작하는지 (로그인 상태) |
| `npm run litellm` 설치 실패 | `python3 --version`이 3.9 이상인지. `services/litellm/.venv`를 지우고 다시 실행 |
| 임베딩 서버가 모델 파일을 못 찾음 | 4-1의 모델 파일 준비 |

## 8. 알아 둘 점

- **로컬 실행 전용입니다.** 온보딩 API는 Vite 개발·프리뷰 서버 안에서만 동작하므로, `npm run build` 결과물을 정적 호스팅에 올리면 온보딩 화면은 동작하지 않습니다.
- **키는 `.env.local`에만 둡니다.** 변수 이름에 `VITE_`를 붙이면 브라우저 번들에 들어가므로 붙이지 않습니다.
- **LLM은 Claude만 씁니다.** 고객 보안 가이드에 따른 제약이라 `services/litellm/config.yaml`에 다른 모델을 넣지 않습니다.
- **«로컬 브리지»는 오프라인이 아닙니다.** 이 PC에서 도는 것은 Claude Code까지이고, 답변 생성은 로그인된 계정으로 Anthropic 서버에서 이루어집니다. 질문 뒤 약 2초에 첫 글자가 나오기 시작해 4초쯤 끝납니다.
- **`ANTHROPIC_API_KEY`는 넣지 않아도 됩니다.** `.env.local`에 넣어 두더라도 기본 모델(`hr-onboarding`)은 계속 로컬 브리지를 쓰고, `ONBOARDING_LLM_MODEL=hr-onboarding-api`로 바꿨을 때만 그 키로 호출합니다.
- **입사자와 체크리스트는 예시 데이터입니다.** 미답변 질문, 질문 순위, 도우미 답변은 실제 기록과 규정에서 나옵니다.

## 9. AI 작업 · 알림 · 정기 실행

전체 내용은 [docs/jobs-design.md](docs/jobs-design.md)에 있고, 여기에는 실행하는 사람이 알아야 할 것만 옮깁니다.

| 부품 | 하는 일 | 저장 위치 |
|---|---|---|
| 작업 | Claude 호출처럼 오래 걸리는 일을 등록해 두고 뒤에서 처리 (채용 적합성 분석, 수습 평가 질문 생성, 원온원 동기화·요약) | `hr_jobs` |
| 알림 | 평가자 요청·후속 조치 담당 지정·보고서 전달·리마인드를 쌓아 둠. **실제 메신저로 보내지 않고 기록만 남깁니다** | `hr_outbox` |
| 정기 실행 | 리마인드·기한 확인·동기화 8가지를 정해진 시각에 실행 | `hr_cron_runs` |

### 처음 한 번

`docs/supabase-onboarding.sql`을 SQL Editor에서 다시 실행합니다(6·7절이 추가됐고, 다시 실행해도 안전합니다). 실행하기 전에는 작업·알림·이력서 본문이 메모리에만 있어 서버를 다시 띄우면 사라집니다. 기존 화면의 저장은 영향이 없습니다.

### 버튼을 누르면

| 화면의 버튼 | 일어나는 일 |
|---|---|
| 채용 «AI 적합성 분석 실행» | 검토 중인 지원자마다 분석 작업을 등록. 가린 본문이 있고 «가림 확인»이 끝난 이력서만 분석 |
| 수습평가 «AI 평가 질문 재생성» | 포지션과 과거 평가 기준으로 질문 초안 생성 (대상자 이름은 AI에 넣지 않음) |
| 원온원 «Notion 재동기화» | 데이터팩의 가공 면담 기록을 읽어 요약 카드와 집계를 만듦. 실제 노션에 연결하지 않습니다 |

작업은 몇 초 뒤에 끝납니다. 화면은 아직 진행 상태를 보여 주지 않으므로 **화면에 다시 들어와야 결과가 보입니다.** 상태는 API로 볼 수 있습니다.

```bash
curl -s http://localhost:19070/api/jobs            # 최근 작업과 상태
curl -s http://localhost:19070/api/notifications   # 쌓인 알림
curl -s http://localhost:19070/api/cron            # 정기 실행 일정, 워커가 떠 있는지
```

AI는 초안만 만듭니다. 지원자의 검토 단계, 평가 기준 확정, 전환 판단은 바꾸지 않습니다.

### 정기 실행

```bash
npm run worker                      # 계속 띄워 둔다
npm run job -- onboarding.remind    # 하나만 지금 한 번
```

| 이름 | 언제 | 하는 일 |
|---|---|---|
| `outbox.dispatch` | 1분마다 | 쌓인 알림 처리 |
| `jobs.reap` | 5분마다 | 멈춘 작업 되돌리기 |
| `one-on-one.sync` | 매일 06:00 | 면담 기록 동기화 후 요약 |
| `onboarding.remind` | 평일 09:00 | 진행이 느린 입사자 리마인드 |
| `onboarding.due` | 평일 09:00 | 기한 지난 온보딩 항목을 담당별로 알림 |
| `probation.deadline` | 평일 09:00 | 수습 종료 14일·7일 전 평가 미응답 알림 |
| `recruiting.stale` | 평일 09:00 | 리더 판단이 3영업일 넘게 밀린 지원자 알림 |
| `one-on-one.overdue` | 평일 09:00 | 기한 지난 후속 조치 알림 |

워커를 띄우지 않아도 버튼으로 시작한 작업은 웹 앱이 직접 처리합니다. 돌지 않는 것은 위 일정뿐입니다.

### 이력서 본문과 개인정보 암호화

지금 화면은 이력서의 파일 이름만 보냅니다. 본문을 넣으려면 API를 직접 부릅니다(화면 작업은 아직입니다).

```bash
# 1) 본문 등록 — 가린 본문과 지원자가 만들어진다. 응답의 masked[0].id 가 이력서 id
curl -s -X POST http://localhost:19070/api/recruiting/resumes -H 'content-type: application/json' \
  -d '{"jobId":"JD-PD-03","files":[{"name":"Resume_홍길동.txt","text":"…이력서 본문…"}]}'
# 2) 가린 본문 확인 (필요하면 PATCH 로 회사·학교 이름을 업종으로 고친다)
curl -s http://localhost:19070/api/recruiting/resumes/<id>
# 3) 가림 확인 — 이 뒤부터 분석할 수 있다
curl -s -X POST http://localhost:19070/api/recruiting/resumes/<id>/mask-confirm -H 'x-hr-role: hr' \
  -H 'content-type: application/json' -d '{"extraPii":["규칙이 놓친 값"]}'
# 4) 원문 보기 (HR 역할만, 볼 때마다 기록이 남는다)
curl -s http://localhost:19070/api/recruiting/resumes/<id>/original -H 'x-hr-role: hr'
```

- 서버는 본문 텍스트만 받습니다. PDF·DOCX를 읽지 않습니다.
- Supabase에는 **가린 본문**(이름은 번호로, 연락처·주소·주민번호·연봉은 지움)과 **원문**을 저장합니다. AI에는 가린 본문만 들어갑니다.
- 원문의 연락처·주소·주민번호는 `AES_256_ENCRYPTION_KEY`로 **AES-256-GCM** 암호화해 저장합니다. 규칙이 놓친 값에 대비해 원문 전체도 암호화해 두고, 표식으로 바꾼 본문은 «가림 확인» 뒤에만 채웁니다.
- 키가 없거나 모양이 틀리면 본문 저장을 거절합니다. 평문으로 대신 저장하지 않습니다.
- **키를 잃으면 원문을 되살릴 수 없습니다.**

암호화가 막는 범위는 **Supabase 대시보드나 DB 사본을 본 사람**까지입니다. 이 서버에 닿을 수 있는 사람은 원문 보기 API를 부를 수 있습니다(로그인이 없어 역할 헤더는 누구나 바꿀 수 있습니다). 지금은 127.0.0.1에서만 받으므로 이 PC를 쓰는 사람으로 한정됩니다.

### 온보딩 체크리스트를 데이터팩으로

```bash
npm run seed:onboarding -- --datapack --dry   # 넣을 내용 미리 보기
npm run seed:onboarding -- --datapack         # 56항목 + 채다온의 진행 기록
```

**기존 체크리스트 항목과 체크 기록을 지우고 다시 넣습니다**(입사자·질문 기록은 남습니다). 진행 기록이 실제 자료인 사람은 채다온뿐이고, 예시 입사자는 지금의 완료 비율만 옮깁니다. 입사자 화면을 채다온으로 보려면 `.env.local`에 `ONBOARDING_HIRE_ID=E-15`를 넣습니다.

### 화면

채용·수습평가·원온원·오프보딩 화면은 고치지 않았습니다. 기존 API의 경로와 응답을 유지해 지금 화면이 그대로 동작하고, 화면에서 바꾸면 좋은 것(토스트 문구, 작업 진행 표시, 이력서 본문 전송과 «가림 확인» 버튼, 역할 헤더)은 설계 문서 9절에 프런트 담당용 안내로 적어 두었습니다.

### 알아 둘 점과 아직 확인하지 못한 것

- **워커는 뜨자마자 12시간 안에 지난 그날 회차를 돌립니다.** 오전 11시에 띄우면 06:00의 원온원 동기화와 09:00의 리마인드가 바로 실행됩니다. 원온원 동기화가 한 번 돌면 화면의 예시 집계가 데이터팩 기록의 실제 집계로 바뀝니다.
- 워커를 며칠 띄워 두고 정기 실행이 매일 제시각에 도는 것은 확인하지 못했습니다(몇 분만 띄워 봤습니다).
- 데이터팩 체크리스트는 2026-12-01에 Supabase로 가져왔습니다(항목 56개, 입사자 7명, 진행 기록 392행). 가져오기 전의 입사자·항목·체크 기록은 `tmp/onboarding-backup-before-datapack.json`에 있습니다(이 PC에만 있고 커밋하지 않습니다). 입사자 화면은 `ONBOARDING_HIRE_ID`를 넣기 전까지 이수진(`H-01`)을 보여 줍니다.
