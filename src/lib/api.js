import { useQuery } from '@tanstack/react-query';

export async function fetchJson(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
  return res.json();
}

/** 미션별 화면 데이터 조회 */
export const useOverview = () =>
  useQuery({ queryKey: ['overview'], queryFn: () => fetchJson('/api/overview') });
export const useRecruiting = () =>
  useQuery({ queryKey: ['recruiting'], queryFn: () => fetchJson('/api/recruiting') });
/** 온보딩은 목업이 아니라 서버 미들웨어(server/onboardingApi.js → Supabase)에서 읽는다. 화면에 들어올 때마다 새로 읽는다 */
export const useOnboarding = () =>
  useQuery({
    queryKey: ['onboarding'],
    queryFn: () => fetchJson('/api/onboarding'),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: 'always',
  });
/** 온보딩 도우미 제시질문 — 서버 미들웨어가 Supabase 에서 읽는다 (server/onboardingApi.js). 실패해도 화면은 그대로 동작 */
export const useOnboardingSuggestions = () =>
  useQuery({
    queryKey: ['onboarding', 'suggestions'],
    queryFn: () => fetchJson('/api/onboarding/suggestions'),
    staleTime: 5 * 60_000,
  });
export const useProbation = () =>
  useQuery({ queryKey: ['probation'], queryFn: () => fetchJson('/api/probation') });
export const useOneOnOne = () =>
  useQuery({ queryKey: ['one-on-one'], queryFn: () => fetchJson('/api/one-on-one') });
export const useOffboarding = () =>
  useQuery({ queryKey: ['offboarding'], queryFn: () => fetchJson('/api/offboarding') });

/** 목업 AI 실행 지연 */
export const simulateAi = (ms = 1200) => new Promise((r) => setTimeout(r, ms));
