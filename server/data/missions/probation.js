export const probation = {
  positions: ['Data Analyst', 'Product Manager', 'Backend Engineer'],
  pastRecords: [
    {
      position: 'Data Analyst',
      title: '2026 상반기 Data Analyst 수습평가',
      summary: '핵심 지표: SQL 쿼리 정확도, 대시보드 비즈니스 해석력, 유관 부서 커뮤니케이션 속도',
    },
    {
      position: 'Product Manager',
      title: '2026 상반기 PM 수습평가',
      summary: '핵심 지표: 요구사항 정의 품질, 우선순위 의사결정 근거, 이해관계자 정렬',
    },
    {
      position: 'Backend Engineer',
      title: '2026 상반기 Backend 수습평가',
      summary: '핵심 지표: 코드 리뷰 품질, 장애 대응 참여도, 설계 문서화',
    },
  ],
  targets: [
    {
      id: 'P-201',
      name: '정민우',
      position: 'Data Analyst',
      team: '데이터비즈니스팀',
      joinedAt: '2026-08-24',
      dday: 'D-6 종료',
      status: { label: '리더 판단', tone: 'info' },
      evaluators: '최현수 리드, 동료 2인',
      leaderName: '최현수 리드',
      responses: { done: 3, total: 3 },
      criteria: {
        generatedAt: '2026-11-18T10:20:00+09:00',
        confirmed: true,
        items: [
          {
            title: '직무 역량 · 데이터 정합성',
            question: '제품 지표를 정의하고 SQL/BI 대시보드를 오류 없이 독립적으로 구축했는가?',
          },
          {
            title: '협업 · 인사이트 전달력',
            question: '비개발 직군(PM, 마케팅)이 이해할 수 있는 언어로 분석 근거를 설명하는가?',
          },
        ],
      },
      results: {
        average: 4.4,
        generatedAt: '2026-11-24T07:55:00+09:00',
        summary:
          '리더와 동료 모두 데이터 추출 속도와 SQL 정확도를 강점으로 꼽았습니다(평균 4.6점). 다만 주간 리포트 작성 시 핵심 결론을 상단에 배치하는 구조화가 보완되면 좋겠다는 의견이 2건 확인되었습니다.',
        rows: [
          {
            item: '직무 · SQL 정확도',
            leader: 4.7,
            peer: 4.6,
            comment: '퍼널 쿼리 오류 0건, 대시보드 자동화 기여',
          },
          {
            item: '보고 구조 · 소통',
            leader: 4.0,
            peer: 4.2,
            comment: '요청 응답은 빠르나 결론 요약 포맷 개선 권장',
          },
        ],
      },
      decision: {
        status: 'pending',
        note: '정규직 전환을 승인합니다. 전환 후 1:1 미팅에서 리포팅 템플릿 가이드를 함께 점검하겠습니다.',
      },
    },
    {
      id: 'P-202',
      name: '강지혜',
      position: 'Product Manager',
      team: '프로덕트팀',
      joinedAt: '2026-09-01',
      dday: 'D-14 종료',
      status: { label: '기준 확정 대기', tone: 'warning' },
      evaluators: '이강민 리드, 동료 2인',
      leaderName: '이강민 리드',
      responses: { done: 0, total: 3 },
      criteria: {
        generatedAt: '2026-11-22T16:40:00+09:00',
        confirmed: false,
        items: [
          {
            title: '직무 역량 · 요구사항 정의',
            question: 'PRD에 문제 정의, 성공 지표, 범위 제외 항목이 명확히 포함되어 있는가?',
          },
          {
            title: '협업 · 우선순위 정렬',
            question: '스프린트 중 우선순위 변경 시 근거와 영향을 이해관계자에게 사전 공유했는가?',
          },
        ],
      },
      results: null,
      decision: { status: 'pending', note: '' },
    },
    {
      id: 'P-203',
      name: '오현준',
      position: 'Backend Engineer',
      team: '플랫폼개발팀',
      joinedAt: '2026-08-17',
      dday: '평가 완료',
      status: { label: '전환 확정', tone: 'success' },
      evaluators: '김태현 테크리드, 동료 2인',
      leaderName: '김태현 테크리드',
      responses: { done: 3, total: 3 },
      criteria: {
        generatedAt: '2026-11-05T11:00:00+09:00',
        confirmed: true,
        items: [
          {
            title: '직무 역량 · 코드 품질',
            question: '리뷰 지적 사항을 반복하지 않고 테스트 커버리지를 유지하는가?',
          },
          {
            title: '협업 · 장애 대응',
            question: '온콜 장애 발생 시 원인 분석과 회고 문서를 주도적으로 작성했는가?',
          },
        ],
      },
      results: {
        average: 4.6,
        generatedAt: '2026-11-15T09:10:00+09:00',
        summary:
          '코드 리뷰 품질과 장애 대응 회고 작성에서 일관되게 높은 평가를 받았습니다(평균 4.6점). 설계 문서의 의사결정 배경 기록을 보강하면 좋겠다는 의견이 1건 있었습니다.',
        rows: [
          { item: '직무 · 코드 품질', leader: 4.8, peer: 4.6, comment: '테스트 커버리지 82% 유지' },
          {
            item: '협업 · 장애 대응',
            leader: 4.5,
            peer: 4.5,
            comment: '장애 회고 문서 2건 주도 작성',
          },
        ],
      },
      decision: {
        status: 'approved',
        note: '정규직 전환을 승인합니다. 다음 분기 결제 모듈 리팩터링 오너로 지정 예정입니다.',
        decidedBy: '김태현 테크리드',
        decidedAt: '2026-11-17T15:30:00+09:00',
      },
    },
  ],
};
