import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { fetchJson, sendJson } from '@/lib/api';

/** 오프보딩 — 실제 Node 서버(server/offboarding) API */
const BASE = '/api/offboarding';
export const OFFBOARDING_KEY = ['offboarding'];

export const useOffboardingData = () =>
  useQuery({ queryKey: OFFBOARDING_KEY, queryFn: () => fetchJson(BASE), retry: 0 });

export const useRecordDetail = (id) =>
  useQuery({
    queryKey: [...OFFBOARDING_KEY, 'record', id],
    queryFn: () => fetchJson(`${BASE}/records/${id}`),
    enabled: Boolean(id),
  });

/** 에이전트 실행 상태 — 진행 중이면 1.5초마다 다시 조회 */
export const useAgentRun = (runId) =>
  useQuery({
    queryKey: [...OFFBOARDING_KEY, 'run', runId],
    queryFn: () => fetchJson(`${BASE}/agent/runs/${runId}`),
    enabled: Boolean(runId),
    refetchInterval: (q) => (q.state.data?.status === 'running' ? 1500 : false),
    retry: 0,
  });

function useInvalidatingMutation(mutationFn) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => qc.invalidateQueries({ queryKey: OFFBOARDING_KEY }),
  });
}

export const useStartRun = () => useMutation({ mutationFn: () => sendJson('POST', `${BASE}/agent/runs`) });
export const useSaveReview = () =>
  useInvalidatingMutation((review) => sendJson('PUT', `${BASE}/report/review`, review));
export const useDeliver = () => useInvalidatingMutation(() => sendJson('POST', `${BASE}/report/deliver`));
export const useFollowUp = () =>
  useInvalidatingMutation(({ id, ...body }) => sendJson('PATCH', `${BASE}/tasks/${id}`, body));
