export const offboarding = {
  reasons: {
    window: '최근 6개월',
    total: 15,
    generatedAt: '2026-11-20T09:00:00+09:00',
    items: [
      { label: '커리어 성장·역할 모호성', count: 6 },
      { label: '보상·평가 기준 납득도', count: 4 },
      { label: '온보딩 및 초기 적응 어려움', count: 3 },
      { label: '개인 사유·학업', count: 2 },
    ],
  },
  orgs: [
    { name: '프로덕트본부', count: 6, topIssue: '역할·R&R 이슈' },
    { name: '엔지니어링본부', count: 5, topIssue: '보상·레벨링' },
    { name: '비즈니스본부', count: 4, topIssue: '초기 온보딩' },
  ],
  pattern:
    "입사 6개월 미만 조기 퇴사 3건 모두에서 '기대 역할과 실제 업무 불일치'가 공통 원인으로 지목되었습니다.",
  interviews: [
    {
      id: 'EXIT-2026-15',
      org: '프로덕트',
      tenure: '근속 1년 4개월',
      date: '2026-11-15',
      category: '커리어 성장',
      summary: '직무 확장 기회 부족과 차기 역할 로드맵 부재를 주요 사유로 언급했습니다.',
    },
    {
      id: 'EXIT-2026-14',
      org: '엔지니어링',
      tenure: '근속 2년 1개월',
      date: '2026-11-04',
      category: '보상·평가',
      summary: '레벨링 기준이 공개되지 않아 평가 결과에 대한 납득이 어려웠다고 답했습니다.',
    },
    {
      id: 'EXIT-2026-13',
      org: '비즈니스',
      tenure: '근속 5개월',
      date: '2026-10-28',
      category: '초기 온보딩',
      summary: '입사 전 안내받은 역할과 실제 담당 업무 간 차이가 컸다고 답했습니다.',
    },
    {
      id: 'EXIT-2026-12',
      org: '프로덕트',
      tenure: '근속 4개월',
      date: '2026-10-11',
      category: '초기 온보딩',
      summary: '온보딩 기간 중 버디·멘토 배정이 늦어 초기 적응이 어려웠다고 답했습니다.',
    },
    {
      id: 'EXIT-2026-11',
      org: '엔지니어링',
      tenure: '근속 3년 2개월',
      date: '2026-09-26',
      category: '개인 사유',
      summary: '대학원 진학을 사유로 퇴사하며, 조직 경험에 대해서는 긍정적으로 평가했습니다.',
    },
  ],
  report: {
    generatedAt: '2026-11-20T09:05:00+09:00',
    status: 'HR_REVIEW',
    aiDraft:
      '[4분기 핵심 제언]\n1. 채용 JD와 입사 후 90일 목표(30-60-90 Plan) 간 정합성 점검을 수습 1개월 차 체크인에 의무화할 것을 권장합니다.\n2. 반기 평가 피드백 이후 보상 레벨링 기준에 대한 리더-구성원 1:1 설명 세션을 표준화해야 합니다.',
  },
  tasks: [
    {
      id: 'T-1',
      title: '수습 1개월 차 역할 정합성 체크인 도입',
      target: '전 본부 리드',
      due: '2026-12-10',
      status: { label: '전달 대기', tone: 'info' },
    },
    {
      id: 'T-2',
      title: '엔지니어링 레벨링 가이드라인 사내 공개',
      target: 'CTO / 피플팀',
      doneAt: '2026-11-12',
      status: { label: '조치 완료', tone: 'success' },
    },
  ],
};
