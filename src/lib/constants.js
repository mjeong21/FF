/** 공통 레코드 상태 (SPEC §8.1) */
export const RECORD_STATUS = {
  AI_DRAFT: { label: 'AI 생성 초안', tone: 'ai' },
  HR_REVIEW: { label: 'HR 검토 대기', tone: 'warning' },
  LEADER_APPROVAL: { label: '리더 판단 대기', tone: 'info' },
  APPROVED: { label: '승인 완료', tone: 'success' },
  REVISION_REQUESTED: { label: '수정 요청', tone: 'error' },
  REJECTED: { label: '반려', tone: 'error' },
};

export const ROLES = {
  hr: { label: 'HR 담당자' },
  leader: { label: '현업 리더' },
};

export const MISSIONS = [
  { id: 'overview', path: '/', label: 'Overview' },
  { id: 'recruiting', path: '/recruiting', label: '채용 (Recruiting)' },
  { id: 'onboarding', path: '/onboarding', label: '온보딩 (Onboarding)' },
  { id: 'probation', path: '/probation', label: '수습평가 (Probation Review)' },
  { id: 'one-on-one', path: '/one-on-one', label: '원온원 (1:1 Meeting)' },
  { id: 'offboarding', path: '/offboarding', label: '오프보딩 (Offboarding)' },
];
