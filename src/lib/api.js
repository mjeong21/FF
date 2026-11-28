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
export const useOnboarding = () =>
  useQuery({ queryKey: ['onboarding'], queryFn: () => fetchJson('/api/onboarding') });
export const useProbation = () =>
  useQuery({ queryKey: ['probation'], queryFn: () => fetchJson('/api/probation') });
export const useOneOnOne = () =>
  useQuery({ queryKey: ['one-on-one'], queryFn: () => fetchJson('/api/one-on-one') });
export const useOffboarding = () =>
  useQuery({ queryKey: ['offboarding'], queryFn: () => fetchJson('/api/offboarding') });

/** 목업 AI 실행 지연 */
export const simulateAi = (ms = 1200) => new Promise((r) => setTimeout(r, ms));
