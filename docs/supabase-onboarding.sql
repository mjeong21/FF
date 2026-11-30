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
