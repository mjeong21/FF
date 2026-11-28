export const onboarding = {
  hire: {
    name: '이수진',
    team: '플랫폼개발팀',
    position: 'Backend Engineer',
    startDate: '2026-12-01',
  },
  steps: [
    { id: 1, label: '정보 입력', done: true },
    { id: 2, label: '자료 연동', done: true },
    { id: 3, label: '변경사항 정리', done: true },
    { id: 4, label: 'HR 확인·수정', done: true },
    { id: 5, label: '페이지·체크리스트', done: true },
    { id: 6, label: '전달', done: false },
  ],
  messages: [
    {
      id: 'm1',
      from: 'user',
      author: '박서연 · HR 매니저',
      step: '1단계 입사자 정보 입력',
      text: '새 입사자 온보딩 준비해줘. 이수진님(플랫폼개발팀 · Backend Engineer), 2026.12.01 입사, 하이브리드(주 2회 재택), 장비는 MacBook Pro 16이야. 기존 체크리스트랑 변경된 사내 규정 비교해서 정리해줘.',
      at: '2026-11-24T09:12:00+09:00',
    },
    {
      id: 'm2',
      from: 'ai',
      kind: 'comparison',
      stage: '2·3단계 완료 · 기존 체크리스트(2026.06) 및 최신 규정 대조',
      text: '기존 Backend 직군 온보딩 체크리스트를 불러와 2026.11 개정 사내 규정과 비교했습니다. 아래 2건의 변경사항을 반영해 안내 초안을 정리했어요.',
      comparison: {
        before: {
          label: '기존 온보딩 기준 (2026.06)',
          items: ['수습 3개월 전일 오피스 출근 필수', '보안 교육: 입사 1주차 오프라인 집합'],
        },
        after: {
          label: '최신 사내 규정 반영 (2026.11)',
          items: ['입사 2주차부터 주 2회 재택근무 가능', '보안 교육: LMS 온라인 이수 및 퀴즈'],
        },
      },
      followUp:
        '수정하거나 추가할 안내 항목이 있다면 말씀해 주세요. 확인이 끝나면 입사자용 안내 페이지와 체크리스트를 생성할게요.',
      at: '2026-11-24T09:12:30+09:00',
    },
    {
      id: 'm3',
      from: 'user',
      author: '박서연 · HR 매니저',
      step: '4단계 확인·수정',
      text: '좋아. 첫 출근 안내에 오전 10:00 본사 8층 피플라운지 방문을 명시하고, 팀 버디는 김태현님으로 배정해서 안내 페이지와 체크리스트 생성해줘.',
      at: '2026-11-24T09:15:00+09:00',
    },
    {
      id: 'm4',
      from: 'ai',
      kind: 'artifacts',
      stage: '5단계 생성 완료 · 6단계 전달 준비',
      text: '수정사항을 반영해 이수진님 전용 온보딩 안내 페이지와 체크리스트를 생성했습니다. 아래 버튼으로 바로 전달할 수 있습니다.',
      at: '2026-11-24T09:15:40+09:00',
    },
  ],
  guidePage: {
    title: '이수진님, 플랫폼개발팀에 오신 것을 환영합니다',
    sections: [
      { label: '첫 출근', value: '2026.12.01 (월) 오전 10:00 · 본사 8층 피플라운지' },
      { label: '장비 수령', value: 'MacBook Pro 16 · 피플라운지에서 IT 담당자에게 수령' },
      { label: '팀 버디', value: '김태현님 · 첫날 14:00 팀 소개 미팅' },
      { label: '근무 형태', value: '입사 2주차부터 주 2회 재택근무 가능 (하이브리드)' },
      { label: '보안 교육', value: 'LMS 온라인 이수 및 퀴즈 · 입사 1주차 내 완료' },
    ],
  },
  checklist: [
    { id: 'c1', label: 'IT 장비 준비 (MacBook Pro 16)', status: 'done' },
    { id: 'c2', label: '사내 계정 발급', status: 'scheduled' },
    { id: 'c3', label: '입사자 안내 페이지 발송', status: 'pending' },
    { id: 'c4', label: '팀 리더·버디 확인 요청', status: 'pending' },
    { id: 'c5', label: 'LMS 보안 교육 등록', status: 'done' },
  ],
};
