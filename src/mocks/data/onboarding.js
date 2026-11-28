/** 온보딩 — 입사자 화면(도우미 챗봇·체크리스트) + HR 전용(미답변 질문·진행률·FAQ) */
export const onboarding = {
  hire: {
    id: 'H-01',
    name: '이수진',
    team: '플랫폼개발팀',
    position: 'Backend',
    day: 4,
  },

  /** 온보딩 도우미 지식베이스 — 키워드 매칭 목업 */
  knowledgeBase: [
    {
      id: 'kb-card',
      keywords: ['법인카드', '카드'],
      answer: '입사 2주차에 경영지원팀에서 발급합니다.',
      source: '온보딩 가이드 3장 《비용 처리》',
    },
    {
      id: 'kb-meal',
      keywords: ['식대', '점심'],
      answer:
        '점심 식대는 1일 12,000원 한도이며, 법인카드로 결제하거나 익월 5일까지 영수증을 제출해 정산합니다.',
      source: '온보딩 가이드 4장 《복지 제도》',
    },
    {
      id: 'kb-leave',
      keywords: ['연차', '반차', '휴가'],
      answer: '수습 기간에도 발생한 연차를 사용할 수 있으며, 반차는 오전·오후 단위로 신청합니다.',
      source: '온보딩 가이드 2장 《근태·휴가》',
    },
    {
      id: 'kb-device',
      keywords: ['장비', '모니터', '주변기기'],
      answer: 'IT 헬프데스크 포털에서 신청하며, 팀 리드 승인 후 3영업일 내 지급됩니다.',
      source: 'IT 온보딩 매뉴얼 1장',
    },
    {
      id: 'kb-checkup',
      keywords: ['건강검진'],
      answer: '수습 기간에도 건강검진 지원 대상에 포함됩니다. 피플팀 포털에서 예약해 주세요.',
      source: '온보딩 가이드 4장 《복지 제도》',
    },
  ],

  messages: [
    { id: 'm1', from: 'user', text: '법인카드는 언제 받을 수 있나요?' },
    {
      id: 'm2',
      from: 'ai',
      text: '입사 2주차에 경영지원팀에서 발급합니다.',
      source: '온보딩 가이드 3장 《비용 처리》',
    },
    { id: 'm3', from: 'user', text: '재택근무는 주 몇 회까지 되나요?' },
    { id: 'm4', from: 'escalated', questionId: 'Q-1' },
  ],

  checklist: [
    '사내 Google Workspace 계정 및 이메일 활성화',
    '정보보안 서약서 및 개인정보 보호 동의서 서명',
    '사원증 발급 및 오피스 출입 권한 등록',
    'MacBook Pro 16 및 기본 주변기기 수령',
    'Slack 워크스페이스 참여 및 프로필 설정',
    '2단계 인증(OTP) 및 사내 VPN 접속 테스트',
    '피플팀 웰컴 오리엔테이션(복리후생·근태) 참석',
    '급여 계좌 등록 및 4대 보험 취득 서류 제출',
    '소속 팀 주간 스탠드업 및 팀 소개 미팅',
    '온보딩 버디(김태현님)와 첫 점심 및 Q&A',
    'Notion 팀 위키 및 아키텍처 문서 열람 권한 확인',
    'GitHub 조직 초대 수락 및 SSH 키 등록',
    '로컬 개발 환경 세팅 및 테스트 서버 빌드',
    'Jira·Linear 스프린트 보드 및 배포 규칙 숙지',
    'LMS 온라인 필수 정보보안 교육 이수 및 퀴즈',
    '법정 의무교육(직장 내 괴롭힘·성희롱 예방) 수강',
    '팀 리드와 30-60-90일 수습 목표 1:1 정렬 미팅',
    '유관 부서(PM·QA·데이터팀) 담당자 인사',
    '첫 온보딩 티켓(Starter Task) PR 리뷰 완료',
    '입사 1주차 회고 설문 및 피드백 제출',
  ].map((label, i) => ({ id: `chk-${i + 1}`, label, done: i < 12 })),

  /** 챗봇이 답하지 못해 HR에 전달된 질문 */
  questions: [
    {
      id: 'Q-1',
      text: '재택근무는 주 몇 회까지 되나요?',
      asker: '이수진',
      askerMeta: '플랫폼개발팀 · 입사 4일차',
      askedAt: '2026-11-27',
      reason: '최신 2026.11 개정안 미색인',
      keywords: ['재택'],
      status: 'pending',
      aiDraft: {
        basis: '사내 규정집 2026.11 기반',
        text: '입사 1주차 오리엔테이션 이후 2주차부터 팀 리드와의 합의를 거쳐 주 최대 2회까지 재택근무가 가능합니다.',
      },
      suggestedSource: '온보딩 가이드 2장 《근무 형태 및 하이브리드》',
    },
    {
      id: 'Q-2',
      text: '야근 식대 영수증 마감일은 언제인가요?',
      asker: '김민재',
      askerMeta: '비즈니스운영팀 · 입사 2일차',
      askedAt: '2026-11-26',
      reason: '야근 식대 정산 기한 항목 없음',
      keywords: ['야근 식대', '영수증'],
      status: 'pending',
      aiDraft: {
        basis: '경비 처리 지침 2026.07 기반',
        text: '야근 식대 영수증은 사용일이 속한 달의 다음 달 5일까지 경비 시스템에 제출해야 정산됩니다.',
      },
      suggestedSource: '온보딩 가이드 3장 《비용 처리》',
    },
    {
      id: 'Q-3',
      text: '개발용 유료 IDE 라이선스 신청 방법은?',
      asker: '최유진',
      askerMeta: '프로덕트팀 · 입사 5일차',
      askedAt: '2026-11-25',
      reason: '소프트웨어 라이선스 신청 절차 미등록',
      keywords: ['라이선스', 'IDE'],
      status: 'pending',
      aiDraft: {
        basis: 'IT 자산 관리 규정 기반',
        text: 'IT 헬프데스크 포털의 「소프트웨어 신청」 메뉴에서 신청하면 팀 리드 승인 후 라이선스가 발급됩니다.',
      },
      suggestedSource: 'IT 온보딩 매뉴얼 1장',
    },
    {
      id: 'Q-4',
      text: '건강검진 지원 대상에 수습기간도 포함되나요?',
      asker: '정다은',
      askerMeta: '데이터비즈니스팀 · 입사 3일차',
      askedAt: '2026-11-20',
      reason: '복지 제도 수습 적용 범위 미기재',
      keywords: ['건강검진'],
      status: 'answered',
      answeredAt: '2026-11-22',
      answer: '수습 기간에도 건강검진 지원 대상에 포함됩니다. 피플팀 포털에서 예약해 주세요.',
      source: '온보딩 가이드 4장 《복지 제도》',
      scope: 'all',
    },
  ],

  /** 입사자별 진행률 (20개 항목 기준). H-01(이수진)은 체크리스트 상태로 실시간 계산 */
  hires: [
    { id: 'H-01', name: '이수진', team: '플랫폼개발팀 · Backend', day: 4, done: 12, pending: '로컬 개발 환경 세팅, LMS 보안 교육' },
    { id: 'H-02', name: '최유진', team: '프로덕트팀 · Designer', day: 5, done: 18, pending: '1주차 회고 설문 제출' },
    { id: 'H-03', name: '김민재', team: '비즈니스운영팀 · Ops', day: 5, done: 7, pending: '보안 서약서 서명, 법정 의무교육', delayed: '필수 보안 교육 미이수 (D-2)' },
    { id: 'H-04', name: '정다은', team: '데이터비즈니스팀 · Analyst', day: 3, done: 15, pending: 'Jira 보드 숙지, 유관 부서 인사' },
    { id: 'H-05', name: '박준형', team: '플랫폼개발팀 · Frontend', day: 4, done: 14, pending: 'Starter Task PR 리뷰' },
    { id: 'H-06', name: '한소희', team: '피플팀 · People Partner', day: 5, done: 16, pending: '30-60-90 목표 정렬 미팅' },
  ],
  checklistTotal: 20,

  /** 최근 30일 도우미 질문 빈도 */
  faq: {
    generatedAt: '2026-11-27T06:00:00+09:00',
    totalAnalyzed: 142,
    insight:
      "상위 5개 질문이 전체 문의의 64%를 차지합니다. 2위 '재택근무 횟수' 항목의 가이드 보강 시 HR 전달 건수를 약 30% 줄일 수 있습니다.",
    items: [
      { rank: 1, short: '법인카드', question: '법인카드는 언제 받을 수 있나요?', category: '비용·총무', count: 34, source: '온보딩 가이드 3장 《비용 처리》' },
      { rank: 2, short: '재택근무', question: '재택근무는 주 몇 회까지 되나요?', category: '근무 형태·근태', count: 26, questionId: 'Q-1' },
      { rank: 3, short: '식대', question: '점심·야근 식대 한도와 정산 방법은?', category: '복리후생·식대', count: 15, source: '온보딩 가이드 4장 《복지 제도》' },
      { rank: 4, short: '연차', question: '수습 기간 중 연차·반차 사용이 가능한가요?', category: '휴가·근태', count: 10, source: '온보딩 가이드 2장 《근태·휴가》' },
      { rank: 5, short: 'SW·장비', question: '개발용 소프트웨어·장비 추가 신청 경로는?', category: 'IT·보안', count: 6, source: 'IT 온보딩 매뉴얼 1장' },
    ],
  },
};
