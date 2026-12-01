import { fetchJson, sendJson } from '@/lib/api';

// 수습평가 진행 기록 저장소 — 서버(server/probationReviews.js)를 거쳐 Supabase probation_reviews 에 둔다.
// 테이블이 아직 없으면 서버가 메모리에 두고 store 가 'memory' 로 온다 (서버를 다시 띄우면 사라진다).
const BASE = '/api/probation/reviews';

export const loadReviews = async () => (await fetchJson(BASE)).items;
/** @returns {{ id, updatedAt, store: 'supabase' | 'memory' }} */
export const saveReview = (review) =>
  sendJson('PUT', `${BASE}/${encodeURIComponent(review.id)}`, review);
