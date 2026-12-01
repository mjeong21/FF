# HR AI Workspace — 개발 스펙 (Frontend)

> 이 문서는 `hr_ai_workspace_design_system.md`를 바탕으로 한 **구현 기준 문서**다.
> 화면·컴포넌트를 만들 때 이 문서를 단일 기준(Single Source of Truth)으로 따른다.
> 디자인 시스템 원문과 충돌하면 **이 문서의 "결정 사항"이 우선**한다 (§12 참고).

---

## 1. 제품 개요

- **무엇:** HR 담당자와 현업 리더를 위한 AI 보조 HR 운영 워크스페이스 (데스크톱 우선 B2B SaaS)
- **핵심 원칙:** 명확성(Clarity) · 감사 가능성(Auditability) · 신뢰(Trust)
- **가장 중요한 UX 규칙:** **AI가 만든 초안/분석**과 **사람이 검토·승인한 기록**은 항상 시각적으로 구분된다.
  - AI 산출물 → `ai` 색상 컨테이너 + `AI 생성 초안` / `AI 분석 결과` 배지 + 근거(rationale) 표시
  - 사람 검토 영역 → 역할 표시(`HR 담당자 검토`, `현업 리더 최종 판단`) + 다음 단계 CTA
  - 민감 인사 정보 노출 시 → 개인정보 안내(Privacy notice) 필수
- **비주얼 톤:** Corporate / Modern 미니멀. 흰색·쿨그레이 표면, 딥 네이비 주요 액션.
  **금지:** 장식용 그라데이션, 글래스모피즘, 무거운 그림자, 반복/장식 애니메이션.

---

## 2. 기술 스택

| 영역 | 선택 | 비고 |
|---|---|---|
| 빌드 | **Vite 6** | 현재 개발 환경 Node 20.12 호환 버전으로 고정 (Vite 7+/React Router 8/MSW 3은 Node ≥20.19~22 필요). Node 업그레이드 시 상향 가능 |
| UI | **React 19** + **JavaScript (JSX)** | TypeScript 사용 안 함. 필요한 곳은 JSDoc으로 타입 힌트 |
| 스타일 | **Tailwind CSS v4** (`@tailwindcss/vite`) | 디자인 토큰은 CSS 변수 + `@theme`로 정의 (§4) |
| 라우팅 | **React Router v7** (`react-router`) | 라이브러리 모드, `createBrowserRouter` |
| 서버 상태 | **TanStack Query v5** | 목업 API 호출/캐싱 |
| 클라이언트 상태 | **Zustand** | 테마, 사이드바, 선택 상태 등 전역 UI 상태만 |
| 폼 | **React Hook Form** + **Zod** | 검증 스키마는 Zod |
| 접근성 프리미티브 | **Radix UI** (Dialog, DropdownMenu, Tabs, Tooltip, Popover, Checkbox) | 스타일 없이 동작만 사용, 스타일은 Tailwind |
| 아이콘 | **lucide-react** | 기본 크기 16/20px, `strokeWidth={1.75}` |
| 차트 | 자체 HTML 컴포넌트 (`components/charts/`) | 현재 막대형만 필요해 Recharts 미도입. 추이(라인) 차트가 필요해지면 Recharts 도입. 색상은 `--chart-*` 토큰만 사용 (§4.5) |
| 유틸 | **clsx** + **tailwind-merge** → `cn()` | 클래스 병합 |
| 날짜 | **date-fns** | 표시 형식은 `YYYY.MM.DD` 고정 (§9) |
| 목업 API | **MSW 2 (Mock Service Worker)** | 백엔드 없이 개발, 실제 API로 교체 용이. `VITE_USE_MOCKS=false` 로 해제. 실제 서버로 옮긴 경로(현재 `/api/offboarding`)는 MSW 핸들러에서 빼고 Vite 프록시로 보낸다 |
| API 서버 | **Node.js + Express 5** (`server/`) | AI 에이전트 · 실제 데이터 처리. 자세한 규칙은 §14 |
| AI | **OpenAI SDK** (`openai` 6.x, Responses API) — 기본 / **Anthropic SDK** (`@anthropic-ai/sdk`, Tool Runner) — 선택 | `.env` 의 `AI_PROVIDER` 로 고른다. 기본 모델 `gpt-6.2-astra` (Claude 는 `claude-opus-5-5`). API 키는 서버에만 둔다 (§14). openai 7.x 는 Node 22 이상이라 6.x 로 고정 |
| 품질 | ESLint (flat config) + Prettier + `prettier-plugin-tailwindcss` | 클래스 자동 정렬 |
| 테스트 | Vitest + React Testing Library | 핵심 컴포넌트·유틸 위주 |

### 설치 명령 (참고)

```bash
npm install        # package.json 기준 설치
npm run dev        # 개발 서버 (MSW 목업 자동 시작)
npm run build && npm run preview
```

- 현재 설치된 Radix 패키지: `react-dialog`, `react-tooltip`. Tabs·DropdownMenu·Checkbox 등은 필요해질 때 추가
- 테스트(Vitest/RTL)와 ESLint 설정은 아직 미구성

---

## 3. 폴더 구조

```
src/
├─ main.jsx                 # 엔트리: QueryClientProvider, RouterProvider, MSW 시작
├─ index.css                # Tailwind import + 디자인 토큰 (§4)
├─ app/
│  └─ router.jsx            # 라우트 정의 + 페이지 메타(handle)
├─ layouts/
│  └─ AppShell.jsx          # Sidebar + Header + <main> (§6)
├─ components/
│  ├─ ui/                   # Button, Badge/StatusPill, Card/KpiCard, Table, Field, SegmentedControl, Dialog, Tooltip, States, Toaster
│  ├─ ai/                   # AiDraftPanel/EvidenceItem, HumanReviewPanel, PrivacyNotice/PrivacyChip
│  ├─ charts/               # StackedBarChart, BarList
│  └─ shell/                # Sidebar, Header
├─ features/                # 도메인별 화면 (§10)
│  ├─ overview/
│  ├─ recruiting/
│  ├─ onboarding/
│  ├─ probation/
│  ├─ one-on-one/
│  └─ offboarding/
├─ lib/
│  ├─ api.js                # fetchJson + 미션별 useQuery 훅
│  ├─ cn.js                 # clsx + tailwind-merge (type-* 그룹 등록)
│  ├─ format.js             # 날짜/숫자/퍼센트 포맷터
│  └─ constants.js          # 상태 enum, 역할, 라벨 맵
├─ mocks/                   # MSW handlers + data/*.js fixture
└─ stores/                  # uiStore(역할·테마·사이드바), toastStore
server/                     # Node API 서버 (§14) — index.js, offboarding/

```

- 파일명: 컴포넌트 `PascalCase.jsx`, 그 외 `camelCase.js`
- 컴포넌트는 named export, 페이지 컴포넌트만 default export 허용
- import 별칭: `@/` → `src/` (vite.config.js `resolve.alias`)

---

## 4. 디자인 토큰 (Tailwind v4)

### 4.1 원칙

- **모든 색·폰트·반경·모션은 토큰으로만 사용한다.** 임의 HEX (`bg-[#022448]`) 및 Tailwind 기본 팔레트(`bg-blue-500`, `text-gray-600` 등) **사용 금지**.
- 라이트/다크 테마는 CSS 변수 교체 방식. `<html class="dark">` 토글.
- 시맨틱 색(`success`, `warning`, `info`, `ai`)도 CSS 변수로 정의한다. 라이트는 디자인 시스템 원문 값, **다크는 대비 보정값**을 사용한다 (원문 값은 다크 배경에서 컨테이너가 밝게 떠서 본문이 읽히지 않음 — §12).
- **실제 기준은 [`src/index.css`](src/index.css)** 이다. 아래 4.2는 초기 설계 스냅샷이며, 이후 추가된 토큰(다크 시맨틱 보정, `--chart-*`, `animate-surface-enter`)은 index.css를 따른다.

### 4.2 `src/index.css` (초기 스냅샷)

```css
@import "tailwindcss";

@custom-variant dark (&:where(.dark, .dark *));

/* ---------- Light (default) ---------- */
:root {
  --primary: #022448;            --on-primary: #FFFFFF;
  --primary-container: #1E3A5F;  --on-primary-container: #FFFFFF;
  --primary-tint: #EBF1FF;       --on-primary-tint: #133155;
  --secondary: #555F70;          --on-secondary: #FFFFFF;
  --secondary-container: #D6E0F4; --on-secondary-container: #1E293B;
  --tertiary: #341F00;           --on-tertiary: #FFFFFF;
  --tertiary-container: #503300; --on-tertiary-container: #FFEEDC;
  --error: #BA1A1A;              --on-error: #FFFFFF;
  --error-container: #FFDAD6;    --on-error-container: #93000A;
  --background: #F4F5F8;         --on-background: #1A1C1E;
  --surface: #F4F5F8;
  --surface-dim: #DAD9DD;
  --surface-bright: #FFFFFF;
  --surface-container-lowest: #FFFFFF;
  --surface-container-low: #F8F9FB;
  --surface-container: #EEEDF1;
  --surface-container-high: #E9E7EB;
  --surface-container-highest: #E3E2E6;
  --on-surface: #1A1C1E;
  --surface-variant: #E0E2EB;    --on-surface-variant: #43474E;
  --outline: #74777F;            --outline-variant: #D5D8E0;
  --inverse-surface: #2F3033;    --inverse-on-surface: #F1F0F4;
  --inverse-primary: #ADC8F5;
}

/* ---------- Dark ---------- */
.dark {
  --primary: #ADC8F5;            --on-primary: #133155;
  --primary-container: #1E3A5F;  --on-primary-container: #D5E3FF;
  --primary-tint: #133155;       --on-primary-tint: #D5E3FF;
  --secondary: #BDC7DA;          --on-secondary: #273140;
  --secondary-container: #40495A; --on-secondary-container: #D9E3F7;
  --tertiary: #EDBF7F;           --on-tertiary: #452B00;
  --tertiary-container: #503300; --on-tertiary-container: #FFEEDC;
  --error: #FFB4AB;              --on-error: #690005;
  --error-container: #93000A;    --on-error-container: #FFDAD6;
  --background: #121316;         --on-background: #E3E2E6;
  --surface: #121316;
  --surface-dim: #121316;
  --surface-bright: #38393C;
  --surface-container-lowest: #0D0E11;
  --surface-container-low: #1A1C1E;
  --surface-container: #1E2022;
  --surface-container-high: #292A2D;
  --surface-container-highest: #343538;
  --on-surface: #E3E2E6;
  --surface-variant: #43474E;    --on-surface-variant: #C4C6CF;
  --outline: #8E9199;            --outline-variant: #43474E;
  --inverse-surface: #E3E2E6;    --inverse-on-surface: #2F3033;
  --inverse-primary: #455F87;
}

@theme inline {
  /* --- 테마 색 --- */
  --color-primary: var(--primary);
  --color-on-primary: var(--on-primary);
  --color-primary-container: var(--primary-container);
  --color-on-primary-container: var(--on-primary-container);
  --color-primary-tint: var(--primary-tint);
  --color-on-primary-tint: var(--on-primary-tint);
  --color-secondary: var(--secondary);
  --color-on-secondary: var(--on-secondary);
  --color-secondary-container: var(--secondary-container);
  --color-on-secondary-container: var(--on-secondary-container);
  --color-tertiary: var(--tertiary);
  --color-on-tertiary: var(--on-tertiary);
  --color-tertiary-container: var(--tertiary-container);
  --color-on-tertiary-container: var(--on-tertiary-container);
  --color-error: var(--error);
  --color-on-error: var(--on-error);
  --color-error-container: var(--error-container);
  --color-on-error-container: var(--on-error-container);
  --color-background: var(--background);
  --color-on-background: var(--on-background);
  --color-surface: var(--surface);
  --color-surface-dim: var(--surface-dim);
  --color-surface-bright: var(--surface-bright);
  --color-surface-container-lowest: var(--surface-container-lowest);
  --color-surface-container-low: var(--surface-container-low);
  --color-surface-container: var(--surface-container);
  --color-surface-container-high: var(--surface-container-high);
  --color-surface-container-highest: var(--surface-container-highest);
  --color-on-surface: var(--on-surface);
  --color-surface-variant: var(--surface-variant);
  --color-on-surface-variant: var(--on-surface-variant);
  --color-outline: var(--outline);
  --color-outline-variant: var(--outline-variant);
  --color-inverse-surface: var(--inverse-surface);
  --color-inverse-on-surface: var(--inverse-on-surface);
  --color-inverse-primary: var(--inverse-primary);

  /* --- 시맨틱 색 (라이트/다크 공통) --- */
  --color-success: #137333;   --color-on-success: #FFFFFF;
  --color-success-container: #E6F4EA;  --color-on-success-container: #0D5224;
  --color-warning: #B06000;   --color-on-warning: #FFFFFF;
  --color-warning-container: #FEF3C7;  --color-on-warning-container: #78350F;
  --color-info: #1D4ED8;      --color-on-info: #FFFFFF;
  --color-info-container: #DBEAFE;     --color-on-info-container: #1E3A8A;
  --color-ai: #3730A3;        --color-on-ai: #FFFFFF;
  --color-ai-container: #EEF2FF;       --color-on-ai-container: #312E81;

  /* --- 폰트 --- */
  --font-display: "Red Hat Display", "Noto Sans KR", system-ui, sans-serif;
  --font-sans: "Instrument Sans", "Noto Sans KR", system-ui, sans-serif;
  --font-mono: "Source Code Pro", ui-monospace, monospace;

  /* --- 반경 --- */
  --radius-sm: 6px;     /* 배지, 테이블 태그 */
  --radius-base: 8px;   /* 버튼, 인풋, 내부 패널 (= 디자인 시스템 DEFAULT) */
  --radius-md: 12px;    /* 주요 카드, 모달 */
  --radius-lg: 16px;

  /* --- 모션 --- */
  --ease-standard: cubic-bezier(0.2, 0, 0, 1);
}

/* ---------- 타이포그래피 유틸리티 ---------- */
@utility type-display-lg { font-family: var(--font-display); font-size: 36px; font-weight: 700; line-height: 44px; letter-spacing: -0.5px; }
@utility type-display-lg-mobile { font-family: var(--font-display); font-size: 28px; font-weight: 700; line-height: 36px; letter-spacing: -0.25px; }
@utility type-headline-lg { font-family: var(--font-display); font-size: 24px; font-weight: 700; line-height: 32px; letter-spacing: -0.25px; }
@utility type-headline-md { font-family: var(--font-display); font-size: 20px; font-weight: 600; line-height: 28px; letter-spacing: -0.15px; }
@utility type-headline-sm { font-family: var(--font-display); font-size: 16px; font-weight: 600; line-height: 24px; letter-spacing: 0; }
@utility type-body-lg { font-family: var(--font-sans); font-size: 15px; font-weight: 400; line-height: 22px; }
@utility type-body-md { font-family: var(--font-sans); font-size: 14px; font-weight: 400; line-height: 20px; }
@utility type-body-sm { font-family: var(--font-sans); font-size: 13px; font-weight: 400; line-height: 18px; }
@utility type-label-lg { font-family: var(--font-sans); font-size: 14px; font-weight: 600; line-height: 20px; }
@utility type-label-md { font-family: var(--font-sans); font-size: 12px; font-weight: 600; line-height: 16px; letter-spacing: 0.1px; }
@utility type-label-sm { font-family: var(--font-sans); font-size: 12px; font-weight: 500; line-height: 16px; letter-spacing: 0.2px; }
@utility type-mono-sm { font-family: var(--font-mono); font-size: 12px; font-weight: 500; line-height: 16px; }

/* ---------- 모션 유틸리티 ---------- */
@utility transition-state { transition-property: color, background-color, border-color, box-shadow, opacity; transition-duration: 120ms; transition-timing-function: ease-out; }
@utility transition-surface { transition-property: opacity, transform; transition-duration: 200ms; transition-timing-function: var(--ease-standard); }

@layer base {
  html { @apply bg-background text-on-background type-body-md antialiased; }
  :focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after { transition-duration: 0ms !important; animation-duration: 0ms !important; }
  }
}
```

### 4.3 폰트 로딩 (`index.html`)

```html
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@600;700&family=Instrument+Sans:wght@400;500;600&family=Source+Code+Pro:wght@500&family=Noto+Sans+KR:wght@400;500;600;700&display=swap" rel="stylesheet" />
<html lang="ko">
```

### 4.4 토큰 사용 규칙 요약

| 용도 | 클래스 |
|---|---|
| 페이지 배경 | `bg-background` |
| 기본 카드 | `bg-surface-container-lowest border border-outline-variant rounded-md` |
| 보조 패널/섹션 | `bg-surface-container-low` 또는 `bg-surface-container` |
| 본문 텍스트 | `text-on-surface` / 보조 텍스트 `text-on-surface-variant` |
| 구분선 | `border-outline-variant` (1px) |
| 그림자 | **`shadow-sm`만** 허용 — 팝오버, 드롭다운, 플로팅 패널 |
| 반경 | 버튼/인풋 `rounded-base`, 카드/모달 `rounded-md`, 배지 `rounded-sm`, 상태 pill·아바타 `rounded-full` |
| 숫자 | 지표·점수·퍼센트·카운트는 반드시 `tabular-nums` |
| ID/타임스탬프 | `type-mono-sm` |

> ⚠️ Tailwind 기본 `rounded`(접미사 없음), `shadow`, `shadow-md` 이상, `bg-gradient-*`, `backdrop-blur-*` 사용 금지.

### 4.5 차트 색상 (`--chart-1..3`)

디자인 시스템에 카테고리 팔레트가 없어 추가했다. **상태색(success/warning/error/info)과 `ai`는 차트 시리즈 색으로 쓰지 않는다** (상태 의미와 혼동).

| 토큰 | 라이트 | 다크 | 용도 |
|---|---|---|---|
| `chart-1` | `#2A5BA8` | `#3A6BC0` | 1번 시리즈 / 단일 시리즈 막대 |
| `chart-2` | `#B87714` | `#D08C2A` | 2번 시리즈 |
| `chart-3` | `#5B8DE0` | `#6F9AE6` | 3번 시리즈 |

- 순서 고정(재정렬·순환 금지). 비슷한 파랑 둘(1·3)이 붙지 않도록 2번에 주황을 둔다.
- 색약 시뮬레이션·대비 검증 통과(라이트 #FFFFFF, 다크 #0D0E11 기준). 시리즈를 늘리면 재검증한다.
- 차트에는 범례, 호버/포커스 툴팁, 표 보기 전환을 함께 제공한다 (`StackedBarChart`).

---

## 5. 간격 & 그리드

Tailwind 기본 스페이싱(1 = 4px)이 디자인 시스템 4/8px 리듬과 일치하므로 그대로 사용한다.

| 토큰 | 값 | Tailwind |
|---|---|---|
| gutter-xs | 4px | `1` |
| gutter-sm | 8px | `2` |
| gutter-md | 16px | `4` |
| gutter-lg / section / page-margin | 24px | `6` |
| gutter-xl | 32px | `8` |

- 홀수 값(`p-[5px]`, `gap-3.5` 등) 사용 금지. 4의 배수만.
- 콘텐츠 그리드: `grid grid-cols-12 gap-4` (밀도 낮은 영역은 `gap-6`)
- 섹션 간 간격: `space-y-6`

---

## 6. 애플리케이션 셸

```
┌──────────────┬──────────────────────────────────────────────┐
│              │ Header (64px, sticky)                         │
│   Sidebar    ├──────────────────────────────────────────────┤
│   (240px,    │ Main (fluid, p-6, 12-col grid) — 페이지 콘텐츠  │
│   fixed)     │                                               │
└──────────────┴──────────────────────────────────────────────┘
```

> 화면 시안(overview / recruiting / onboarding / probation / 1:1 / offboarding HTML)에 맞춰 **페이지 타이틀은 Header에 둔다.** 별도 PageHeader 영역은 두지 않는다.

### Sidebar (`<aside>`) — `components/shell/Sidebar.jsx`
- `w-60` (240px, 디자인 시스템 기준. 시안의 288px 대신 디자인 시스템 값 채택)
- 상단: 로고 영역 높이 64px (헤더와 정렬)
- NavItem: 2줄 라벨 — 한글 `type-label-lg` + 영문 서브라벨 `type-label-sm` (240px에서 "수습평가 (Probation Review)"가 잘리는 문제 해소, 디자인 시스템 "영문은 괄호 또는 서브라벨" 규칙)
- 활성 NavItem: `bg-primary-tint text-on-primary-tint` + 아이콘 `text-primary`, `aria-current="page"` (NavLink 기본)
- 하단: 사용자 정보

### Header (`<header>`) — `components/shell/Header.jsx`
- `h-16 sticky top-0 z-20 bg-surface-container-lowest border-b border-outline-variant px-6`
- 좌: 페이지 타이틀 `type-headline-md` + `/` + 설명 `type-body-sm` (설명은 `xl` 이상에서만 표시)
- 우: 개인정보 보호 칩(`PrivacyChip`, §8.4) → 역할 전환(`HR 담당자 | 현업 리더` SegmentedControl) → 테마 토글
- 타이틀·설명·보호 칩 문구는 **라우트 `handle`** 로 정의한다 (`app/router.jsx`)
- 하위 화면: `handle.back = { to, label }` → 좌측에 `← label /` 링크, `handle.scope` → 보호 칩 대신 전용 칩

### 역할 전환 (Role)
헤더의 역할 전환 칩은 **역할에 따라 화면이 달라지는 곳에만** 표시한다. 라우트 `handle.roleScope` 로 지정 (`lib/constants.js` 의 `ROLE_SCOPES`).

| roleScope | 칩 | 상태 (`useUiStore`) | 적용 화면 |
|---|---|---|---|
| `'work'` | HR 담당자 / 현업 리더 | `role` | 채용, 수습평가, 오프보딩, 검토 · 의사결정 업무 |
| `'onboarding'` | HR 담당자 / 신규 입사자 | `onboardingRole` | 온보딩 메인 |
| 미지정 | 숨김 | — | Overview, 원온원, 온보딩 하위 화면 3개(HR 전용), 404 |

- 두 역할 상태는 서로 독립적으로 유지한다 (온보딩에서 신규 입사자로 바꿔도 채용의 역할 선택은 유지)
- **work:** 사람 검토 영역은 현재 역할이 담당 역할일 때만 입력·확정 가능. 아니면 읽기 전용 + "OO 모드에서 입력할 수 있습니다" 안내 (`HumanReviewPanel locked`)
- **onboarding:** HR 담당자 = 입사자 화면 미리보기 + HR 담당자 화면 카드 / 신규 입사자 = 본인 화면(도우미 챗봇 + 체크리스트)만. HR 전용 하위 화면(답 등록·진행률·FAQ)은 처음부터 HR 담당자 화면이므로 역할 칩 없이 `HR 담당자 전용` 칩만 표시. 신규 입사자 모드에서 주소로 직접 들어오면 잠금 화면 + HR 담당자 전환 버튼
- 새 화면 추가 시: 역할별로 보이는 것·할 수 있는 것이 다르면 roleScope 지정, 같으면 지정하지 않는다

### Main (`<main>`)
- `flex-1 min-w-0 p-6`

### 반응형
- 데스크톱 우선. 기준 최소 폭 **1280px** 최적화.
- `< 1024px`: 사이드바를 오버레이 드로어로 전환 (헤더 좌측 메뉴 버튼)
- `< 768px`: 타이틀 `type-display-lg-mobile` 적용, 테이블은 가로 스크롤 컨테이너로 감싼다. (모바일은 열람 위주, 편집 기능 완성도는 후순위)

---

## 7. 컴포넌트 스펙

> 원 디자인 시스템이 참조하는 `components/*.html` 스티커 시트는 현재 저장소에 없으므로, 아래 정의를 기준으로 구현한다. 시트가 제공되면 시각 디테일을 그에 맞춰 보정한다.

모든 프리미티브는 `src/components/ui/`에 위치하고, `className` prop을 받아 `cn()`으로 병합한다.

### 7.1 Button (`Button.jsx`)

Props: `variant`, `size`, `leftIcon`, `rightIcon`, `loading`, `disabled`, `asChild?`, 나머지는 `<button>`에 전달. 기본 `type="button"`.

| variant | 클래스 | 용도 |
|---|---|---|
| `primary` | `bg-primary text-on-primary hover:bg-primary-container` | 화면당 주요 액션 1개 |
| `secondary` | `bg-surface-container-lowest text-on-surface border border-outline-variant hover:bg-surface-container-low` | 보조 액션 |
| `tonal` | `bg-primary-tint text-on-primary-tint hover:bg-secondary-container` | 강조 보조 |
| `ghost` | `text-on-surface-variant hover:bg-surface-container-low` | 툴바, 테이블 행 액션 |
| `danger` | `bg-error text-on-error hover:opacity-90` | 삭제·반려 등 파괴적 액션 |
| `ai` | `bg-ai text-on-ai hover:opacity-90` | `AI 분석 실행` 등 AI 트리거 전용 |

| size | 클래스 |
|---|---|
| `sm` | `h-8 px-3 gap-1.5 type-label-md` |
| `md` (기본) | `h-10 px-4 gap-2 type-label-lg` |
| `lg` | `h-12 px-5 gap-2 type-label-lg` |

- 공통: `inline-flex items-center justify-center rounded-base transition-state disabled:opacity-40 disabled:pointer-events-none`
- `loading`: 아이콘 자리에 스피너, `aria-busy="true"`, 클릭 차단. 라벨은 유지(예: `분석 중…`)
- **IconButton** (`button-icon`): 정사각 `size-8` / `size-10`, `aria-label` **필수**
- **라벨 규칙:** 동사형 결과 라벨 사용. `확인`/`제출` 단독 사용 금지 → `검토 결과 확정`, `리더에게 승인 요청`, `개선 과제 등록`

### 7.2 Badge (`Badge.jsx`, `StatusPill.jsx`)

- **Badge** (태그형): `inline-flex items-center gap-1 h-6 px-2 rounded-sm type-label-md`
- **StatusPill** (상태): `rounded-full h-6 px-2.5` + 선택적 dot
- **badge-numeric:** `min-w-5 h-5 px-1.5 rounded-full bg-error text-on-error type-label-md tabular-nums` (99 초과 시 `99+`)
- **badge-dot:** `size-2 rounded-full` + 시맨틱 색. 색만으로 의미 전달 금지 → 텍스트 라벨 동반 또는 `aria-label`

| tone | 배경 / 텍스트 | 대표 라벨 |
|---|---|---|
| `success` | `bg-success-container text-on-success-container` | 승인 완료, 완료 |
| `warning` | `bg-warning-container text-on-warning-container` | 검토 대기 |
| `error` | `bg-error-container text-on-error-container` | 리스크, 이슈 |
| `info` | `bg-info-container text-on-info-container` | 진행 중, 안내 |
| `ai` | `bg-ai-container text-on-ai-container` | AI 생성 초안, AI 분석 결과 |
| `neutral` | `bg-surface-container text-on-surface-variant` | 임시저장, 보관 |

### 7.3 Card (`Card.jsx`)

| 변형 | 스펙 |
|---|---|
| `card-elevated` | `bg-surface-container-lowest border border-outline-variant rounded-md p-6` — 기본 콘텐츠 카드 |
| `card-action` | elevated + 하단 액션 영역 `border-t border-outline-variant pt-4 mt-4 flex justify-end gap-2` |
| `card-interactive` | elevated + `hover:border-outline hover:bg-surface-container-low transition-state cursor-pointer`, 전체가 `<a>`/`<button>`이거나 내부 primary 링크로 접근 가능 |
| `card-interactive-2` (KPI 카드) | `p-5`, 라벨 `type-label-md text-on-surface-variant` / 값 `type-display-lg tabular-nums` / 증감 `type-label-md` + success·error 색 + ▲▼ 아이콘 |

하위 구성: `Card.Header`(타이틀 `type-headline-sm` + 우측 액션), `Card.Body`, `Card.Footer`.

### 7.4 Table (`Table.jsx`, `DataTable.jsx`)

- 컨테이너: `bg-surface-container-lowest border border-outline-variant rounded-md overflow-hidden`
- `thead`: `bg-surface-container-low type-label-md text-on-surface-variant`, `th` 높이 40px, `px-4`, `text-left`
- `tbody tr`: 높이 52px, `border-t border-outline-variant`, `td` `type-body-md px-4`
- 숫자 열: `text-right tabular-nums`, ID 열: `type-mono-sm text-on-surface-variant`, 날짜 열: `YYYY.MM.DD`

| 변형 | 추가 동작 |
|---|---|
| `table-standard` | 읽기 전용 |
| `table-interactive` | 행 `hover:bg-surface-container-low cursor-pointer`, 행 클릭 → 상세, Enter 키 지원, 정렬 가능한 헤더(`aria-sort`) |
| `table-selectable` | 첫 열 체크박스(Radix Checkbox), 헤더 전체선택(indeterminate 지원), 선택 시 상단에 일괄 액션 바(`bg-primary-tint`, "N건 선택됨" + 액션) |

- 공통 부가 요소: 툴바(검색, 필터, 열 설정), 페이지네이션(`type-body-sm`, 페이지당 20/50/100), 빈 상태, 로딩 스켈레톤(행 5개)

### 7.5 Tabs (`Tabs.jsx`, Radix Tabs 기반)

- `tabs-horizontal`: 리스트 `flex gap-6 border-b border-outline-variant`, 트리거 `h-11 type-label-lg text-on-surface-variant border-b-2 border-transparent -mb-px`, 활성 `text-primary border-primary`
- `tabs-with-icon`: 트리거에 16px 아이콘 + 라벨(+선택적 `badge-numeric`)
- 패널 전환: `transition-surface` (opacity)
- 키보드: 좌/우 화살표 이동(Radix 기본)

### 7.6 폼 요소

- **Input / Select / Textarea:** `h-10 px-3 rounded-base bg-surface-container-lowest border border-outline-variant type-body-md placeholder:text-on-surface-variant/70 focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20`
- 에러: `border-error` + 하단 `type-body-sm text-error` 메시지, `aria-invalid`, `aria-describedby` 연결
- **Label:** `type-label-md text-on-surface mb-1.5`, 필수 항목은 `*`(`text-error`) + `aria-required`
- 도움말: `type-body-sm text-on-surface-variant`

### 7.7 오버레이

- **Dialog/Modal:** `bg-surface-container-lowest rounded-md shadow-sm border border-outline-variant`, 폭 `sm 400 / md 560 / lg 720px`, 오버레이 `bg-inverse-surface/40` (blur 금지), 진입 `transition-surface`
  - 파괴적 확인 모달: 결과를 명시한 제목 (`이 평가 초안을 삭제할까요?`) + `danger` 버튼 (`초안 삭제`)
- **Dropdown / Popover / Tooltip:** `rounded-base shadow-sm border border-outline-variant bg-surface-container-lowest`, Tooltip은 `bg-inverse-surface text-inverse-on-surface type-label-sm`
- **Toast:** 우하단, `bg-inverse-surface text-inverse-on-surface rounded-base`, 4초 후 자동 닫힘, 실행 취소 액션 선택적

### 7.8 상태 화면

- **Empty:** 아이콘(40px, `text-outline`) + `type-headline-sm` 제목 + `type-body-md` 설명 + 다음 행동 CTA
- **Loading:** 스켈레톤 `bg-surface-container rounded-base` (애니메이션은 `prefers-reduced-motion` 시 정지; 기본도 은은한 pulse만)
- **Error:** `bg-error-container text-on-error-container` 인라인 배너 + `다시 시도` 버튼

---

## 8. AI / Human 구분 패턴 (핵심)

### 8.1 레코드 상태 흐름

```
AI_DRAFT ──▶ HR_REVIEW ──▶ LEADER_APPROVAL ──▶ APPROVED
 (AI 생성 초안)  (HR 담당자 검토)   (현업 리더 최종 판단)    (승인 완료)
     │              │                   │
     └──────────────┴──── REJECTED / REVISION_REQUESTED (반려·수정 요청)
```

`src/lib/constants.js`:

```js
export const RECORD_STATUS = {
  AI_DRAFT:          { label: 'AI 생성 초안',   tone: 'ai' },
  HR_REVIEW:         { label: 'HR 검토 대기',   tone: 'warning' },
  LEADER_APPROVAL:   { label: '리더 승인 대기', tone: 'warning' },
  APPROVED:          { label: '승인 완료',      tone: 'success' },
  REVISION_REQUESTED:{ label: '수정 요청',      tone: 'error' },
  REJECTED:          { label: '반려',           tone: 'error' },
};
```

### 8.2 `AiDraftPanel` (`components/ai/AiDraftPanel.jsx`)

AI 산출물은 **반드시** 이 컨테이너 안에서 표시한다.

- 컨테이너: `bg-ai-container/60 border border-ai/20 rounded-md p-5` + 좌측 `border-l-4 border-l-ai`
- 헤더: `Sparkles` 아이콘(`text-ai`) + `AI 분석 결과` 또는 `AI 생성 초안` 배지(tone `ai`) + 생성 시각(`type-mono-sm`, `2026.11.28 14:32`) + 모델/버전 표기(선택)
- 본문: 요약 → 점수/지표(있으면) → **근거(Evidence) 목록**
  - `EvidenceList`: 각 항목은 근거 문장 + 출처(문서명/필드, `type-label-sm text-on-surface-variant`)
- 하단 고지: `type-body-sm text-on-ai-container` — "AI가 생성한 초안입니다. 최종 판단은 담당자가 검토 후 확정합니다."
- 액션: `AI 분석 다시 실행`(ghost), `초안을 검토 의견으로 가져오기`(secondary)
- AI 콘텐츠는 **편집 불가 상태로 원본을 보존**하고, 사람이 수정한 내용은 Human 영역에 별도 저장 (감사 추적)
  - 예: 오프보딩 보고서 — AI 원문은 `AiDraftPanel`, HR 수정본은 아래 `HumanReviewPanel` textarea
  - 예: 수습평가 기준 — AI 초안은 패널에 그대로, 수정·확정은 별도 Dialog(HR 검토 표면)에서
- 패널 내부의 하위 항목(근거, 질문 등)은 `bg-surface-container-lowest` 박스로 구분 (`EvidenceItem`)
- **대화형 변형 (`AiMessage`, 온보딩 챗봇):** 같은 시각 언어(좌측 `border-l-ai` + `bg-ai-container/40` + `AI 생성 초안` 배지 + 하단 고지)를 말풍선에 적용. 사용자 메시지는 `bg-primary text-on-primary` 우측 정렬

### 8.3 `HumanReviewPanel`

- 컨테이너: `card-elevated` (흰 카드, AI 색 사용 금지)
- 헤더: 역할 배지 (`HR 담당자 검토` / `현업 리더 최종 판단`, tone `neutral` + `UserCheck` 아이콘) + 담당자 이름·아바타
- 본문: 검토 의견 Textarea, 결정 선택(승인 / 수정 요청 / 반려)
- 액션(다음 단계 CTA 명시): `검토 결과 확정`, `리더에게 승인 요청`, `수정 요청 보내기`
- 확정된 기록: 읽기 전용 + `승인 완료` pill + 확정자·확정 일시(`type-mono-sm`)

### 8.4 `PrivacyNotice`

- 민감 인사 정보(평가, 1:1 내용, 퇴사 사유, 연봉 등)가 표시되는 화면 상단 또는 섹션 상단에 배치
- `bg-surface-container-low border border-outline-variant rounded-base px-4 py-3 flex gap-3` + `ShieldCheck` 아이콘(`text-on-surface-variant`)
- 문구 예: "이 화면에는 민감한 인사 정보가 포함되어 있습니다. 열람 기록이 저장되며, 업무 목적 외 사용을 금합니다."
- **헤더 컴팩트 변형 `PrivacyChip`:** 자물쇠 아이콘 + 화면별 문구(`지원자 개인정보 마스킹`, `퇴사자 익명화 보호` 등). 호버/포커스 시 위 전체 문구를 툴팁으로 표시. 모든 미션 화면에 기본 적용

### 8.5 `AuditTimeline` (상세 화면 사이드)

- 상태 변경 이력: 누가(역할 포함) / 무엇을 / 언제(`YYYY.MM.DD HH:mm`)
- AI 이벤트는 `ai` dot, 사람 이벤트는 `primary` dot

### 8.6 레이아웃 규칙

상세 화면은 기본 **2열**: 좌 `col-span-8` (AI 분석 → 사람 검토 순으로 세로 배치), 우 `col-span-4` (대상자 요약, AuditTimeline).
AI 패널과 사람 검토 패널을 **같은 카드 안에 섞지 않는다.**

---

## 9. 콘텐츠 & 포맷 규칙

- **언어:** 한국어 UI 기본. 표준 도메인 용어는 영어 병기 — `채용 (Recruiting)`, `JD 적합성 분석`, `1:1 인사이트`
- **톤:** 전문적·명확·행동 지향. 존댓말 평서형("~합니다"), 버튼은 명사형/동사형 결과.
- **날짜:** `YYYY.MM.DD`, 시각 포함 시 `YYYY.MM.DD HH:mm` (24시간제)
- **숫자:** 천 단위 콤마, 퍼센트는 소수점 0~1자리(`87.5%`), 모두 `tabular-nums`
- **빈 값:** `—` (em dash), `text-on-surface-variant`

`src/lib/format.js`:

```js
import { format } from 'date-fns';
export const formatDate = (d) => (d ? format(new Date(d), 'yyyy.MM.dd') : '—');
export const formatDateTime = (d) => (d ? format(new Date(d), 'yyyy.MM.dd HH:mm') : '—');
export const formatNumber = (n) => (n ?? null) === null ? '—' : n.toLocaleString('ko-KR');
export const formatPercent = (n, digits = 1) =>
  (n ?? null) === null ? '—' : `${Number(n).toFixed(digits).replace(/\.0$/, '')}%`;
```

---

## 10. 정보 구조 (IA) — 화면 시안 기준 확정

> 사용자 제공 HTML 시안 6종 기준. 화면 구성은 시안을, 토큰·컴포넌트는 이 문서를 따른다.

| 경로 | 메뉴 | 주요 화면 (구현 파일) |
|---|---|---|
| `/` | Overview | KPI 4개, 5대 미션 카드, 오늘의 검토·의사결정 대기 표 (`features/overview`) |
| `/work-items?view=` | └ 검토 · 의사결정 업무 | Overview 지표 카드를 누르면 오는 목록. 보기 전환(HR 검토 대기 · 리더 판단 대기 · 전체 대기 · AI 처리 · 주간 완료율 대상), 단계 처리 버튼은 담당 역할일 때만 표시 (`features/overview/WorkItemsPage.jsx`) |
| `/recruiting` | 채용 (Recruiting) · MISSION 01 | JD 선택·이력서 업로드 → 지원자 표(필터) → AI 적합성 분석 + HR 검토 / 리더 채용 판단 (`features/recruiting`) |
| `/onboarding` | 온보딩 (Onboarding) · MISSION 02 | 입사자 화면 미리보기(온보딩 도우미 챗봇 + 1주차 체크리스트 20개) + **HR 담당자 화면** 카드 3개 → 하위 화면 이동 (`features/onboarding`) |
| `/onboarding/questions` | └ 답하지 못한 질문과 답 등록 (HR 전용) | 미답변 질문 목록 → AI 추천 답변 초안 → HR 공식 답변·출처·반영 범위 등록 |
| `/onboarding/progress` | └ 입사자별 진행률 (HR 전용) | 요약 KPI 3개, 입사자별 체크리스트 진행 표, 미완료자 리마인드 |
| `/onboarding/faq` | └ 자주 묻는 질문 순위 (HR 전용) | AI 질문 패턴 분석, 질문 빈도 TOP 5·가이드 출처·응답 상태 |
| `/probation` | 수습평가 (Probation Review) · MISSION 03 | 대상자 목록(포지션 필터) → AI 평가 질문 초안·HR 확정 → 평가 취합·AI 요약 → 리더 최종 판단 (`features/probation`) |
| `/one-on-one` | 원온원 (1:1 Meeting) · MISSION 04 | Notion 동기화 상태, AI 키워드, 팀별 이슈 누적 막대, 면담 기록·AI 차기 질문, 후속 조치 등록 (`features/one-on-one`) |
| `/offboarding` | 오프보딩 (Offboarding) · MISSION 05 | **실제 API 연동.** 분석 에이전트 실행·진행 로그 → AI 사유 분류 · 조직별 현황 → 익명 퇴사 기록(상세: 정리본 + 분류 근거) → AI 보고서 원본 → HR 검토·수정 → 리더 전달 → 리더 후속 조치 기록 (`features/offboarding`, `server/offboarding`) |

- 데이터: 채용·수습평가·원온원·오프보딩도 목업이 아니라 서버(`GET /api/<mission>`, `server/missionService.js` → Supabase)에서 읽는다. 화면에 들어올 때마다 새로 읽고, 저장·판단 버튼은 서버에 쓴 뒤 돌려받은 기록으로 화면 상태를 바꾼다(실패하면 토스트로 이유를 알린다). 조회 훅과 `sendJson` 은 `src/lib/api.js`, 예시 데이터는 `server/data/missions/`
- Overview 는 목업이 아니라 서버(`GET /api/overview`, Supabase `hr_work_items`)의 집계다. 지표 4개·미션 카드 배지는 업무 항목 수에서 계산된다. 대기 목록은 기한이 오늘이거나 지난 건만 보여 주고(`오늘 N건 · 전체 대기 M건`), 기한 열에 `YYYY.MM.DD` 와 지났으면 `기한 지남`(error pill)을 표시한다
- 온보딩은 목업이 아니라 서버 미들웨어(`server/`) + Supabase 를 쓴다. 화면 4개가 `stores/onboardingStore.js` 를 공유하고, `OnboardingBoundary` 가 화면에 들어올 때마다 `GET /api/onboarding` 으로 다시 적재한다
  - 챗봇: HR 등록 답(화면 지식베이스) → 없으면 서버(`POST /api/onboarding/ask`)가 사내 규정 색인에서 찾아 답변(+출처) / 근거가 없으면 답을 만들지 않고 HR 전달(미답변 질문 생성). 앞 질문에 이어지는 질문은 앞 답변의 근거 문단을 이어 쓴다
  - 답변 말풍선에는 정리된 답 아래 `규정 원문 보기 (N)` 버튼(secondary · sm)을 두고, 누르면 근거 문단 원문을 Dialog(lg)로 보여 준다. 원문은 사람이 쓴 글이므로 Dialog 안에서는 AI 색을 쓰지 않는다
  - 답변 말풍선 라벨: `AI 답변`(LLM이 문장 작성) · `규정 원문 안내`(LLM 없이 원문 인용) · `HR 등록 답변`. 문서끼리 어긋나거나 시행 예정 변경이 걸린 답은 말풍선 안에 `warning` 톤 안내를 넣고, 어긋남이면 `HR 담당자 전달됨` 말풍선을 함께 붙인다
  - 제시질문: 입력창 위에 칩으로 **최대 10개** 표시. 이 대화에서 이미 물어본 질문(공백·문장부호 무시 비교)은 빼고 다음 순서의 질문으로 채운다. 목록은 `GET /api/onboarding/suggestions` (Vite 서버 미들웨어 `server/api.js` → Supabase `onboarding_suggestions`, 실패 시 내장 목록). 칩은 `rounded-full border-outline-variant` + `type-label-md`, 누르면 그 질문을 바로 보낸다
  - HR 답변 등록(반영 범위=전체) → 규정 색인에 추가 → 챗봇이 다음 질문부터 응답 + 질문 순위 '자동 응답' 전환
  - 체크리스트 체크 → DB 저장 → 입사자별 진행률·HR 카드 평균에 반영. 「독려 필요」= 입사 5일차 이후 완료율 50% 미만
  - 자주 묻는 질문 순위: 도우미 질문 기록(최근 30일)을 근거 문단별로 묶어 센 **집계**다. AI 분석이 아니므로 `AiDraftPanel` 이 아닌 일반 카드로 요약을 보여 준다
  - 미완료자 리마인드: 메신저 연동 전이라 버튼은 `미완료자 리마인드 기록`, 표에 기록 시각만 표시
- **하위 화면 규칙:** 라우트 `handle.back` 으로 헤더에 `← 상위 / 타이틀` 표시, `handle.scope` 로 전용 칩(예: `HR 담당자 전용`) 표시. 전용 화면은 역할이 맞지 않으면 잠금 화면 + 역할 전환 버튼
- 현재 검토·승인 등 쓰기 동작은 화면 로컬 상태로 반영 (실제 API 연동 시 mutation + 쿼리 무효화로 교체)

---

## 11. 접근성 & 품질 기준

- WCAG 2.1 AA: 텍스트 대비 4.5:1 이상 (토큰의 on-* 쌍 사용 시 충족)
- 모든 인터랙티브 요소 키보드 조작 가능, `:focus-visible` 링 유지 (제거 금지)
- 아이콘 단독 버튼 `aria-label` 필수, 장식 아이콘 `aria-hidden`
- 상태는 색 + 텍스트(또는 아이콘)로 이중 표현
- 시맨틱 랜드마크: `<aside>`, `<header>`, `<main>`, `<nav aria-label="주 메뉴">`
- 모달: 포커스 트랩·ESC 닫기·열기 전 포커스 복귀 (Radix 기본 동작)
- 모션: 상태 변화 120ms ease-out, 패널/탭 200ms `--ease-standard`, 반복 애니메이션 금지, `prefers-reduced-motion` 준수
- 테이블: `<th scope="col">`, 정렬 시 `aria-sort`

---

## 12. 결정 사항 (원문 불일치·누락 해소)

| 항목 | 원문 | 결정 |
|---|---|---|
| 배경색 | Overview: `#FAF9FC` / YAML: `#F4F5F8` | **YAML 값 `#F4F5F8` 사용** (토큰이 기준) |
| 반경 DEFAULT | `DEFAULT: 8px` | Tailwind v4에서 이름 충돌을 피하려 **`rounded-base`** 로 명명 |
| 컴포넌트 스티커 시트 | `components/*.html` 참조 | 저장소에 없음 → §7 스펙으로 구현, 추후 시트 제공 시 보정 |
| 시맨틱 색 다크 모드 | 단일 값만 정의 | **다크 보정값 추가** (`src/index.css` `.dark`). 원문 컨테이너색(#EEF2FF 등)은 다크 배경에서 본문 대비가 깨짐 |
| 차트 카테고리 색 | 없음 | `--chart-1..3` 추가 (§4.5). 시안의 상태색 시리즈(warning 등)는 사용하지 않음 |
| 사이드바 폭 | 시안: 288px (`w-72`) / 디자인 시스템: 240px | **240px** + 2줄 라벨 |
| 페이지 타이틀 위치 | 초기 스펙: Main 내 PageHeader | **시안대로 Header** 에 배치 (§6) |
| 아이콘 | 시안: Material Symbols | **lucide-react** 유지 (§2) |
| AI 산출물 컨테이너 | 시안: 흰 카드 + AI 배지 | **`AiDraftPanel`** (§8.2) 로 통일 — AI/사람 구분이 제품 핵심 원칙 |
| 리더 승인 버튼 | 시안: `bg-success` 버튼 | `primary` 버튼 (Button에 success 변형 없음, 상태색 장식 사용 금지) |
| 타입스크립트 | — | 사용하지 않음 (요청사항: JavaScript) |
| 기본 테마 | — | 라이트. 사용자 토글 + `localStorage` 저장, 초기값은 `prefers-color-scheme` |

---

## 13. 구현 체크리스트 (PR 셀프 리뷰용)

- [ ] 임의 HEX / Tailwind 기본 팔레트 / 그라데이션 / blur / `shadow-md` 이상 미사용
- [ ] 타이포는 `type-*` 유틸리티만 사용 (`text-lg font-bold` 등 직접 조합 금지)
- [ ] 숫자에 `tabular-nums`, 날짜는 `formatDate` 사용
- [ ] AI 산출물은 `AiDraftPanel` 안에 있고 배지·근거·고지 문구 포함
- [ ] 사람 검토 영역에 역할 배지와 다음 단계 CTA 존재
- [ ] 민감 정보 화면에 `PrivacyNotice` 또는 헤더 `PrivacyChip`(라우트 `handle.privacy`) 존재
- [ ] 사람 검토 영역이 역할 전환(HR/리더)에 따라 잠금·해제되는지 확인
- [ ] 차트는 `--chart-*` 색 + 범례 + 툴팁 (+ 다중 시리즈면 표 보기)
- [ ] 버튼 라벨이 구체적 동사형 (`확인`/`제출` 단독 금지)
- [ ] 키보드/포커스/`aria-*` 점검, 라이트·다크 양쪽 확인
- [ ] 빈/로딩/에러 상태 구현
- [ ] (AI 기능) AI 에 보내는 데이터가 §14.2 개인정보 원칙을 지키는지, AI 결과에 근거 검증이 있는지 확인

---

## 14. 백엔드 · AI 에이전트

### 14.1 구성

```
React (Vite :5173) ──/api/offboarding──▶ Node API 서버 (Express :8787, server/)
        │                                      ├ repository.js  기록 읽기 · 이름 가림 (노션 연동 시 이 파일만 교체)
   나머지 /api/* 는 MSW 목업                     ├ agent.js       에이전트 실행 · 결과 반영
                                               ├ tools.js       도구 정의 (AI 제공자 무관, zod 스키마)
                                               ├ providers/     openai.js (기본) · anthropic.js — AI 호출 어댑터
                                               ├ aggregate.js   집계 (숫자는 코드가 계산)
                                               ├ store.js       결과 저장 (server/.data/, git 제외 → 운영 시 DB)
                                               └ routes.js      HTTP API
```

- 실행: `npm run dev:all` (웹 + API 동시) 또는 `npm run dev` / `npm run dev:server` 따로
- 환경 변수: 프로젝트 루트 `.env` (`.env.example` 참고) — `AI_PROVIDER`(openai 기본 · anthropic), `OPENAI_API_KEY`, `OPENAI_MODEL`, `OPENAI_REASONING_EFFORT`, `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL`, `PORT`. **API 키는 브라우저 코드·커밋에 넣지 않는다**
- 키가 없으면 서버는 뜨지만 에이전트 실행 API 는 503 을 돌려주고, 화면은 실행 버튼을 비활성화한 채 안내한다

### 14.2 개인정보 원칙 (AI 기능 공통)

1. **AI 에는 필요한 층만 보낸다.** 오프보딩은 리더 공유용 「정리본」만 읽는다. 인터뷰 원문 · HR 준비 메모 · 오프더레코드는 다루지 않는다
2. **이름은 서버에서 가린다.** 퇴사자 = 기록 ID(`EXIT-2026-06`), 언급된 사람 = 역할(`담당 리더`, `인수자`). 화면 API 응답에도 이름을 넣지 않는다
3. **목적이 다른 값은 내보내지 않는다.** 예: 노션 「퇴직사유」는 고용보험 신고용 분류라 실제 퇴사 이유로 쓰지 않는다
4. **에이전트 실행은 우리 서버에서 한다.** 인사 데이터가 외부 세션 저장소에 남지 않게 하기 위함
5. **AI 제공자 쪽 보관을 끈다.** OpenAI 는 `store: false` (응답 객체 기본 30일 보관 방지). 이때 `previous_response_id` 를 쓸 수 없으므로 매 단계 `response.output` 전체(추론 항목 포함)를 순서대로 다음 `input` 에 다시 넣는다

### 14.3 에이전트 설계 규칙

- **AI 가 할 일과 사람이 할 일을 나눈다.** 오프보딩 기능 흐름 1~4(불러오기 · 분류 · 반복 이슈 · 인사이트)는 에이전트, 5~6(HR 검토 · 리더 전달 · 후속 기록)은 사람
- **도구로 저장하고 서버가 검증한다.** 저장 도구는 인용문이 실제 정리본에 있는지, 참조한 기록이 분석된 기록인지 확인하고, 틀리면 거절 사유를 돌려줘 에이전트가 고치게 한다
- **숫자는 코드가 계산한다** (`aggregate.js`). AI 는 분류와 해석만 한다
- **실행 결과는 한꺼번에 반영한다.** 보고서까지 저장돼야 결과를 교체하고, 실패하면 이전 결과를 유지한다
- **AI 원본(aiDraft)은 고치지 않는다.** HR 편집본(hr)을 따로 두고 화면도 `AiDraftPanel`(원본) / `HumanReviewPanel`(편집)으로 나눈다 (§8.2)
- **AI 제공자 추가:** `providers/<id>.js` 에 `{ id, label, keyName, model, hasCredentials, run({ system, prompt, tools, log }), describeError }` 를 구현하고 `agent.js` 의 PROVIDERS 에 등록한다. 도구 입력은 어댑터가 zod 스키마로 검증한 뒤 `run` 에 넘긴다
- OpenAI (기본): `gpt-6.2-astra`, `reasoning.effort: high`, 함수 `strict: false` + 서버 zod 검증, 반복 상한 40회, `status: incomplete` · `refusal` 은 실패 처리
- Claude (선택): `claude-opus-5-5`, `effort: high`, 거절 시 서버 측 대체 모델(`fallbacks: "default"`), `max_iterations: 40`
- 역할 검사는 지금 요청 본문의 `by` 값으로만 한다. **운영 전 로그인 사용자 권한으로 바꿔야 한다**

### 14.4 오프보딩 API

| 메서드 · 경로 | 단계 | 설명 |
|---|---|---|
| `GET /api/offboarding` | — | 기록(이름 없음) · 집계 · 보고서 · 과제 · 마지막 실행 · 키 설정 여부 |
| `GET /api/offboarding/records/:id` | — | 익명화된 정리본 + AI 분류 근거 |
| `POST /api/offboarding/agent/runs` | 1~4 | 에이전트 실행 시작 (202). 키 없음 503, 실행 중 409 |
| `GET /api/offboarding/agent/runs/:id` | 1~4 | 실행 상태 · 진행 로그 (화면이 1.5초 간격으로 조회) |
| `PUT /api/offboarding/report/review` | 5 | HR 검토본 저장 (요약 · 과제 · 담당 · 기한 · 포함 여부) |
| `POST /api/offboarding/report/deliver` | 6 | 포함한 과제를 리더에게 전달 (HR 검토 저장 · 기한 필수) |
| `PATCH /api/offboarding/tasks/:id` | 6 | 후속 기록. 상태 변경은 현업 리더만, 메모는 양쪽 |

### 14.5 데이터 (`server/offboarding/data/`)

- 노션 「퇴사자 관리 DB」 + 「퇴사 인터뷰 페이지(정리본)」 구조를 본뜬 로컬 파일
- `EXIT-2026-06`(탁예린)만 제공 자료 기반이고, 나머지 4건의 인터뷰는 **에이전트 개발용 가상 기록**이다. 실제 데이터 연결 시 교체한다
