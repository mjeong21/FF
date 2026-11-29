# HR AI Workspace — 실행 방법

HR 담당자와 현업 리더를 위한 HR 운영 워크스페이스(React)입니다. 채용·수습평가·원온원·오프보딩 화면은 목업 데이터로 동작하고, **온보딩 화면은 실제 서버 코드와 DB(Supabase), 로컬 AI 서비스**를 씁니다.

화면·컴포넌트 규칙은 [SPEC.md](SPEC.md), 코드 구조는 [CLAUDE.md](CLAUDE.md)에 있습니다.

## 1. 한눈에 보기

| 포트 | 무엇 | 실행 명령 | 없으면 |
|---|---|---|---|
| 19070 | 웹 앱 (Vite 개발 서버 + 온보딩 API) | `npm run dev` | 화면이 열리지 않음 |
| 19050 | 임베딩 서버 (BGE-M3) | `npm run embed` | 도우미가 키워드 검색만 씀. 답할 수 있는 질문도 HR에 넘기는 일이 늘어남 |
| 19060 | LiteLLM 게이트웨이 | `npm run litellm` | 도우미가 정리된 답 대신 규정 원문을 그대로 인용 |
| 19065 | Claude 로컬 브리지 | `npm run claude-local` | 위와 같음 (LiteLLM이 Claude를 부르지 못함) |

온보딩 도우미의 호출 경로는 다음과 같습니다.

```
브라우저 → 웹 앱(19070) ─┬─ 임베딩(19050)                     규정 문단 검색
                         ├─ LiteLLM(19060) → 브리지(19065) → 로그인된 Claude Code → Claude   답변 문장
                         └─ Supabase                          제시질문 · 규정 색인 · 미답변 질문 · 진행률 · 질문 기록
```

네 개를 모두 띄우지 않아도 화면은 동작합니다. 온보딩이 아닌 화면만 볼 때는 `npm run dev` 하나면 됩니다.

## 2. 준비물

| 준비물 | 용도 | 확인 · 설치 |
|---|---|---|
| Node.js 20.12 이상 | 웹 앱, 브리지, 스크립트 | `node -v` |
| Python 3.9 이상 | LiteLLM | `python3 --version` |
| llama.cpp | 임베딩 서버 | `brew install llama.cpp` → `which llama-server` |
| BGE-M3 모델 파일 (약 605MB) | 임베딩 서버 | 아래 4-1 |
| Claude Code (로그인된 상태) | 답변 문장 | `claude --version` |
| Supabase 프로젝트 | 온보딩 데이터 저장 | 아래 3-2 |

## 3. 처음 한 번 하는 설정

### 3-1. 설치

```bash
npm install
```

### 3-2. Supabase

1. Supabase 대시보드의 SQL Editor에서 [docs/supabase-onboarding.sql](docs/supabase-onboarding.sql) 전체를 실행합니다. 여러 번 실행해도 안전합니다.

   ```bash
   pbcopy < docs/supabase-onboarding.sql   # 클립보드에 복사한 뒤 SQL Editor에 붙여 넣기
   ```

2. `.env.example`을 `.env.local`로 복사하고 두 값을 채웁니다. `.env.local`은 커밋되지 않습니다.

   ```bash
   cp .env.example .env.local
   ```

   | 변수 | 값 |
   |---|---|
   | `SUPABASE_URL` | `https://<프로젝트>.supabase.co` |
   | `SUPABASE_SERVICE_ROLE_KEY` | 서버 전용 키 (`sb_secret_…`). 변수 이름에 `VITE_`를 붙이지 않습니다 |

3. 제시질문을 올립니다.

   ```bash
   npm run seed:suggestions
   ```

입사자·체크리스트 예시 데이터는 웹 앱이 처음 뜰 때 테이블이 비어 있으면 자동으로 들어갑니다.

### 3-3. 규정 색인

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
| `npm run seed:suggestions` | 제시질문을 Supabase에 올림 (`-- --dry`로 미리 보기) |
| `npm run index:onboarding` | 규정을 색인해 Supabase에 올림 (`-- --dry` 미리 보기, `-- --full` 전부 다시) |
| `npm run eval:onboarding` | 도우미 평가 질문 세트 (`-- --llm`이면 Claude 포함) |

## 7. 문제가 생기면

| 증상 | 확인할 것 |
|---|---|
| `npm run dev`가 포트 오류로 멈춤 | 19070을 쓰는 프로세스가 있음: `lsof -nP -iTCP:19070 -sTCP:LISTEN` |
| 제시질문이 Supabase가 아닌 내장 목록에서 나옴 | `curl -s http://localhost:19070/api/onboarding/suggestions`의 `store`와 `error` 확인. `.env.local` 값, `npm run seed:suggestions` 실행 여부 |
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
