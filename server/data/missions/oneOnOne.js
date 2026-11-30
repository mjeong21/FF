export const oneOnOne = {
  sync: {
    source: 'People_1on1_Archive',
    window: '최근 30일',
    count: 46,
    lastSyncedAt: '2026-11-24T05:10:00+09:00',
    healthy: true,
  },
  keywords: {
    generatedAt: '2026-11-24T05:12:00+09:00',
    items: [
      { label: '배포 병목', count: 14 },
      { label: '요구사항 변경', count: 11 },
      { label: '온보딩 문서 부족', count: 8 },
      { label: '커리어 성장 피드백', count: 7 },
    ],
    evidence:
      "최근 4주간 프로덕트팀·플랫폼팀 1:1 기록에서 'QA 대기 시간'과 '우선순위 변경 공유 지연' 언급이 전월 대비 35% 증가했습니다.",
  },
  teamIssues: {
    series: [
      { key: 'process', label: '업무 프로세스' },
      { key: 'communication', label: '커뮤니케이션' },
      { key: 'growth', label: '성장·보상' },
    ],
    rows: [
      { label: '프로덕트팀 (18건)', values: { process: 10, communication: 7, growth: 4 } },
      { label: '플랫폼개발팀 (16건)', values: { process: 10, communication: 3, growth: 4 } },
      { label: '비즈니스운영팀 (12건)', values: { process: 3, communication: 5, growth: 3 } },
    ],
  },
  records: [
    {
      id: 'R-14',
      title: '프로덕트팀 · 11월 정기 1:1 (#14)',
      date: '2026-11-20',
      tags: ['배포 병목', '우선순위'],
      status: { label: '조치 필요', tone: 'warning' },
      summary:
        '스프린트 후반부 기획 변경이 잦아 QA 병목이 반복되고 있으며, 차기 분기 R&R 명확화에 대한 니즈가 확인되었습니다.',
      aiQuestions: [
        '최근 2주간 QA 대기 시간이 길어졌을 때, 가장 먼저 개선이 필요했던 커뮤니케이션 접점은 어디였나요?',
        '스펙 변경이 생길 때 가장 먼저 공유받고 싶은 정보는 무엇인가요?',
      ],
      generatedAt: '2026-11-24T05:12:00+09:00',
    },
    {
      id: 'R-29',
      title: '플랫폼개발팀 · 11월 정기 1:1 (#29)',
      date: '2026-11-19',
      tags: ['온보딩 문서', '코드리뷰'],
      status: { label: '검토 중', tone: 'info' },
      summary:
        '신규 입사자가 아키텍처 문서 부재로 코드리뷰 대기 시간이 길어지고 있으며, 리뷰 가이드 표준화 요청이 있었습니다.',
      aiQuestions: [
        '최근 코드리뷰에서 가장 반복적으로 받은 피드백 유형은 무엇이었나요?',
        '온보딩 문서 중 가장 먼저 보강되어야 할 영역은 어디라고 생각하나요?',
      ],
      generatedAt: '2026-11-24T05:12:00+09:00',
    },
    {
      id: 'R-08',
      title: '비즈니스운영팀 · 수습 중간 면담 (#08)',
      date: '2026-11-18',
      tags: ['유관부서 협업'],
      status: { label: '완료', tone: 'success' },
      summary:
        '유관부서 요청 창구가 분산되어 있어 우선순위 판단이 어렵다는 의견이 있었고, 주간 협업 채널 단일화로 합의했습니다.',
      aiQuestions: ['협업 채널 단일화 이후 요청 처리 속도에 체감되는 변화가 있었나요?'],
      generatedAt: '2026-11-24T05:12:00+09:00',
    },
  ],
  actions: [
    {
      id: 'A-1',
      title: '스프린트 중간 스펙 동결 기준(Freeze Rule) 수립',
      owner: '이강민 리드',
      due: '2026-12-05',
      status: { label: '진행 중', tone: 'warning' },
    },
    {
      id: 'A-2',
      title: '신규 입사자용 아키텍처 온보딩 Notion 보강',
      owner: '김태현 테크리드',
      due: '2026-11-15',
      status: { label: '완료', tone: 'success' },
    },
  ],
  leaders: ['이강민 리드', '김태현 테크리드', '최현수 리드', '박지원 운영리드'],
};
