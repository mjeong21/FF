import { useQuery } from '@tanstack/react-query';

export async function fetchJson(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) {
    // 서버가 이유를 알려 주면 그 문장을 쓴다: { error: { message } } (server/api.js) 또는 { message } (오프보딩 서버)
    const body = await res.json().catch(() => null);
    const err = new Error(
      body?.error?.message ?? body?.message ?? `요청에 실패했습니다 (${res.status})`,
    );
    err.status = res.status;
    throw err;
  }
  return res.json();
}

/** 쓰기 요청 — 서버가 돌려준 최신 기록을 그대로 반환한다 */
export const sendJson = (method, url, body) =>
  fetchJson(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });

// 미션 화면은 받은 데이터를 화면 상태의 초깃값으로 쓰므로, 들어올 때마다 서버에서 새로 읽는다 (캐시된 옛 값으로 시작하지 않게)
const fresh = { staleTime: 0, gcTime: 0, refetchOnMount: 'always' };

/** 미션별 화면 데이터 조회 */
/** Overview 는 목업이 아니라 서버 미들웨어(server/api.js → Supabase hr_work_items)에서 읽는다 */
export const useOverview = () =>
  useQuery({
    queryKey: ['overview'],
    queryFn: () => fetchJson('/api/overview'),
    staleTime: 0,
    refetchOnMount: 'always',
  });
/** 업무 항목 목록 — view 는 Overview 지표와 같은 범위 (hr-review | leader-decision | pending | ai | weekly) */
export const useWorkItems = (view) =>
  useQuery({
    queryKey: ['work-items', view],
    queryFn: () => fetchJson(`/api/work-items?view=${encodeURIComponent(view)}&limit=500`),
    staleTime: 0,
    refetchOnMount: 'always',
  });
export const useRecruiting = () =>
  useQuery({ queryKey: ['recruiting'], queryFn: () => fetchJson('/api/recruiting'), ...fresh });
/** 온보딩은 목업이 아니라 서버 미들웨어(server/api.js → Supabase)에서 읽는다. 화면에 들어올 때마다 새로 읽는다 */
export const useOnboarding = () =>
  useQuery({
    queryKey: ['onboarding'],
    queryFn: () => fetchJson('/api/onboarding'),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
  });
/** 온보딩 도우미 제시질문 — 서버 미들웨어가 Supabase 에서 읽는다 (server/api.js). 실패해도 화면은 그대로 동작 */
export const useOnboardingSuggestions = () =>
  useQuery({
    queryKey: ['onboarding', 'suggestions'],
    queryFn: () => fetchJson('/api/onboarding/suggestions'),
    staleTime: 5 * 60_000,
  });
export const useProbation = () =>
  useQuery({ queryKey: ['probation'], queryFn: () => fetchJson('/api/probation'), ...fresh });
export const useOneOnOne = () =>
  useQuery({ queryKey: ['one-on-one'], queryFn: () => fetchJson('/api/one-on-one'), ...fresh });
// 오프보딩 조회 · 쓰기는 src/features/offboarding/api.js (오프보딩 API 서버, vite.config.js proxy)

/** 목업 AI 실행 지연 */
export const simulateAi = (ms = 1200) => new Promise((r) => setTimeout(r, ms));
