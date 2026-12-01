import { useQuery } from '@tanstack/react-query';

/** JSON 요청. 실패 시 서버가 준 message 와 status 를 담은 Error 를 던진다 */
export async function fetchJson(url, init) {
  const res = await fetch(url, init);
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const err = new Error(body?.message ?? `요청에 실패했습니다 (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return body;
}

/** JSON 본문을 보내는 요청 */
export const sendJson = (url, method, data) =>
  fetchJson(url, {
    method,
    headers: { 'content-type': 'application/json' },
    body: data === undefined ? undefined : JSON.stringify(data),
  });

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

/** 목업 AI 실행 지연 */
export const simulateAi = (ms = 1200) => new Promise((r) => setTimeout(r, ms));
