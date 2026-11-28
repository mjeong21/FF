/** 공통 레코드 상태 (SPEC §8.1) */
export const RECORD_STATUS = {
  AI_DRAFT: { label: 'AI 생성 초안', tone: 'ai' },
  HR_REVIEW: { label: 'HR 검토 대기', tone: 'warning' },
  LEADER_APPROVAL: { label: '리더 판단 대기', tone: 'info' },
  APPROVED: { label: '승인 완료', tone: 'success' },
  REVISION_REQUESTED: { label: '수정 요청', tone: 'error' },
  REJECTED: { label: '반려', tone: 'error' },
};

/** 업무 화면(채용·수습평가·오프보딩) 역할 */
export const ROLES = {
  hr: { label: 'HR 담당자' },
  leader: { label: '현업 리더' },
};

/** 온보딩 화면 역할 */
export const ONBOARDING_ROLES = {
  hr: { label: 'HR 담당자' },
  newhire: { label: '신규 입사자' },
};

/**
 * 라우트 handle.roleScope → 헤더 역할 전환 칩 구성
 * - 'work': HR 담당자 | 현업 리더
 * - 'onboarding': HR 담당자 | 신규 입사자
 * - 미지정: 역할에 따라 화면이 달라지지 않으므로 칩 숨김
 */
export const ROLE_SCOPES = {
  work: { roles: ROLES, stateKey: 'role', setterKey: 'setRole' },
  onboarding: { roles: ONBOARDING_ROLES, stateKey: 'onboardingRole', setterKey: 'setOnboardingRole' },
};

export const MISSIONS = [
  { id: 'overview', path: '/', label: 'Overview' },
  { id: 'recruiting', path: '/recruiting', label: '채용 (Recruiting)' },
  { id: 'onboarding', path: '/onboarding', label: '온보딩 (Onboarding)' },
  { id: 'probation', path: '/probation', label: '수습평가 (Probation Review)' },
  { id: 'one-on-one', path: '/one-on-one', label: '원온원 (1:1 Meeting)' },
  { id: 'offboarding', path: '/offboarding', label: '오프보딩 (Offboarding)' },
];
