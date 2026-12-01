export const recruiting = {
  jobs: [
    {
      id: 'JD-PD-03',
      title: 'Senior Product Designer (B2B SaaS 플랫폼팀)',
      file: 'JD_ProductDesigner_v3.pdf',
      requirements:
        '[필수] B2B SaaS 디자인 시스템 구축 및 운영 경험 4년 이상 / 복잡한 데이터 테이블·워크플로우 UX 설계 경험 / 개발·PM 직군과의 협업 리딩',
    },
    {
      id: 'JD-BE-07',
      title: 'Senior Backend Engineer (결제 코어팀)',
      file: 'JD_BackendEngineer_v2.pdf',
      requirements:
        '[필수] 대용량 결제 트랜잭션 처리 경험 5년 이상 / Kotlin·Spring 기반 MSA 운영 / 장애 대응 및 온콜 리딩 경험',
    },
    {
      id: 'JD-PP-01',
      title: 'People Partner (피플팀)',
      file: 'JD_PeoplePartner_v1.pdf',
      requirements:
        '[필수] HRBP 또는 조직문화 담당 경력 5년 이상 / 평가·보상 제도 운영 경험 / 데이터 기반 조직 진단 경험',
    },
  ],
  resumes: ['Resume_김도현.pdf', 'Resume_한지민.pdf', 'Resume_최우성.docx', 'Resume_윤서아.pdf'],
  // 예시 지원자의 **가린** 이력서 본문 (가림 확인이 끝난 상태, 원문 없음). 지어낸 내용이다.
  // 이름은 번호로, 전 직장은 업종으로 바꿔 두었고 연락처 · 주소 · 연봉은 없다 — 이 모양이 AI 에 들어간다.
  resumeBodies: [
    {
      candidateId: 'C-1042',
      alias: '지원자-PD-03-001',
      maskedText: `지원자-PD-03-001 · Product Designer · 경력 6년

[경력]
2022.03 – 2025.10  B2B ERP 솔루션 기업 · 시니어 프로덕트 디자이너
- ERP 솔루션 디자인 시스템 2.0 리딩. Figma 토큰을 코드와 자동 동기화하는 파이프라인 구축
- 정산·승인 대시보드 개편으로 과업 완료 시간 28% 단축
- 디자이너 4명, 프런트엔드 개발자 6명과 컴포넌트 기여 프로세스 운영
2019.07 – 2022.02  B2B SaaS 스타트업 · 프로덕트 디자이너
- 관리자 콘솔의 권한 설정 · 데이터 테이블 화면 설계

[프로젝트]
2025.05 – 2025.10  AI 문서 요약 기능 파일럿 (사내 실험, 1건)

[학력]
4년제 대학 시각디자인 전공`,
    },
    {
      candidateId: 'C-1043',
      alias: '지원자-PD-03-002',
      maskedText: `지원자-PD-03-002 · Product Designer · 경력 5년

[경력]
2021.06 – 현재  핀테크 플랫폼 기업 · 프로덕트 디자이너
- 백오피스 디자인 시스템 신규 구축 및 4년 운영
- 대출 심사 워크플로우 재설계, 심사자 처리량 19% 개선
- 스쿼드 협업 프로세스 개선 사례 2건 (디자인 QA 체크리스트, 핸드오프 문서 표준)

[학력]
4년제 대학 산업디자인 전공`,
    },
    {
      candidateId: 'C-1044',
      alias: '지원자-PD-03-003',
      maskedText: `지원자-PD-03-003 · Product Designer · 경력 4년

[경력]
2022.01 – 현재  B2C 커머스 기업 · 프로덕트 디자이너
- 커머스 웹 디자인 시스템 운영 2년
- 셀러 어드민 주문 관리 화면 설계 1건
- 프런트엔드 개발자와 컴포넌트 라이브러리 공동 운영

[학력]
4년제 대학 디지털미디어 전공`,
    },
    {
      candidateId: 'C-1045',
      alias: '지원자-PD-03-004',
      maskedText: `지원자-PD-03-004 · Product Designer · 경력 7년

[경력]
2020.02 – 현재  엔터프라이즈 협업툴 기업 · 디자인 시스템 리드
- 협업툴 디자인 시스템 리드 5년
- 권한·승인 워크플로우 빌더 설계, 특허 출원 1건
- AI 요약 기능 UX 설계 및 출시 (2025.04)
- 개발 · PM 과 분기별 로드맵 리뷰 진행

[학력]
4년제 대학 시각디자인 전공`,
    },
  ],
  candidates: [
    {
      id: 'C-1042',
      name: '김도현',
      summary: '경력 6년 · B2B SaaS',
      score: 92,
      status: 'HR_REVIEW',
      analysis: {
        generatedAt: '2026-11-24T08:42:00+09:00',
        requirements: [
          {
            title: 'B2B SaaS 디자인 시스템 구축 및 운영 (4년+)',
            evidence:
              '전 직장 ERP 솔루션 디자인 시스템 2.0 리딩 (2022.03–2025.10, Figma 토큰 자동화)',
            result: 'met',
          },
          {
            title: '복잡한 데이터 테이블 및 업무 워크플로우 설계',
            evidence: '정산·승인 대시보드 개편으로 과업 완료 시간 28% 단축 사례 기재',
            result: 'met',
          },
          {
            title: 'AI 기능 UX 설계 및 프롬프트 인터랙션 경험',
            evidence:
              '이력서 내 AI 관련 프로젝트는 최근 6개월 파일럿 1건만 명시되어 면접 확인 필요',
            result: 'check',
          },
        ],
        questions: [
          'ERP 디자인 시스템 2.0 운영 시 개발팀과의 토큰 동기화 충돌을 어떻게 해결하셨나요?',
          '최근 진행한 AI 파일럿 프로젝트에서 AI 결과의 불확실성을 UI로 어떻게 신뢰성 있게 전달했나요?',
        ],
      },
      hrNote:
        '포트폴리오 내 데이터 테이블 설계 완성도가 매우 높음. 1차 직무 면접에서 AI UX 경험 및 희망 처우 확인 예정.',
      leaderNote: '',
      leaderName: '이강민 리드',
    },
    {
      id: 'C-1043',
      name: '한지민',
      summary: '경력 5년 · 핀테크 플랫폼',
      score: 86,
      status: 'LEADER_APPROVAL',
      analysis: {
        generatedAt: '2026-11-23T17:10:00+09:00',
        requirements: [
          {
            title: 'B2B SaaS 디자인 시스템 구축 및 운영 (4년+)',
            evidence: '핀테크 백오피스 디자인 시스템 신규 구축 및 4년 운영 (2021.06–현재)',
            result: 'met',
          },
          {
            title: '복잡한 데이터 테이블 및 업무 워크플로우 설계',
            evidence: '대출 심사 워크플로우 재설계, 심사자 처리량 19% 개선',
            result: 'met',
          },
          {
            title: '개발·PM 직군과의 협업 리딩',
            evidence: '스쿼드 내 디자인 리드 역할 명시는 없으나 협업 프로세스 개선 사례 2건',
            result: 'check',
          },
        ],
        questions: [
          '심사 워크플로우 재설계 시 현업 심사자의 반대 의견을 어떻게 설득하셨나요?',
          '디자인 시스템 컴포넌트 기여 프로세스를 다른 팀에 확산한 경험이 있나요?',
        ],
      },
      hrNote: '도메인 적합도 높음. 리더 판단 후 1차 면접 일정 조율 예정.',
      leaderNote: '',
      leaderName: '이강민 리드',
    },
    {
      id: 'C-1044',
      name: '최우성',
      summary: '경력 4년 · 커머스 웹',
      score: 71,
      status: 'REVISION_REQUESTED',
      statusLabel: '요건 확인 필요',
      analysis: {
        generatedAt: '2026-11-23T15:02:00+09:00',
        requirements: [
          {
            title: 'B2B SaaS 디자인 시스템 구축 및 운영 (4년+)',
            evidence: 'B2C 커머스 디자인 시스템 운영 2년 — B2B SaaS 경험 미기재',
            result: 'unmet',
          },
          {
            title: '복잡한 데이터 테이블 및 업무 워크플로우 설계',
            evidence: '셀러 어드민 주문 관리 화면 설계 1건',
            result: 'check',
          },
          {
            title: '개발·PM 직군과의 협업 리딩',
            evidence: '프론트엔드 개발자와 컴포넌트 라이브러리 공동 운영 경험',
            result: 'met',
          },
        ],
        questions: [
          '셀러 어드민 설계 시 대량 데이터 처리 화면에서 가장 어려웠던 점은 무엇이었나요?',
          'B2C 디자인 시스템 경험을 B2B 맥락에 적용한다면 어떤 부분을 바꾸시겠어요?',
        ],
      },
      hrNote: '',
      leaderNote: '',
      leaderName: '이강민 리드',
    },
    {
      id: 'C-1045',
      name: '윤서아',
      summary: '경력 7년 · 엔터프라이즈',
      score: 94,
      status: 'APPROVED',
      statusLabel: '면접 승인 완료',
      analysis: {
        generatedAt: '2026-11-21T10:30:00+09:00',
        requirements: [
          {
            title: 'B2B SaaS 디자인 시스템 구축 및 운영 (4년+)',
            evidence: '엔터프라이즈 협업툴 디자인 시스템 리드 5년',
            result: 'met',
          },
          {
            title: '복잡한 데이터 테이블 및 업무 워크플로우 설계',
            evidence: '권한·승인 워크플로우 빌더 설계 및 특허 출원 1건',
            result: 'met',
          },
          {
            title: 'AI 기능 UX 설계 및 프롬프트 인터랙션 경험',
            evidence: 'AI 요약 기능 UX 설계 및 출시 (2025.04)',
            result: 'met',
          },
        ],
        questions: [
          '워크플로우 빌더의 복잡도를 신규 사용자에게 어떻게 단계적으로 노출하셨나요?',
          'AI 요약 기능 출시 후 신뢰도 관련 피드백을 어떻게 반영하셨나요?',
        ],
      },
      hrNote: '전 항목 충족. 리더 승인 완료되어 면접 일정 확정.',
      leaderNote: '1차 직무 면접 진행 승인합니다. 포트폴리오 리뷰 30분 포함해 주세요.',
      leaderName: '이강민 리드',
      decidedAt: '2026-11-22T14:05:00+09:00',
    },
  ],
};
