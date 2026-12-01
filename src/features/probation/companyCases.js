import sourceBook from './companySources.json' with { type: 'json' };

const activeFile = '03_수습평가/10_채다온_수습평가_진행기록.md';
const pastFile = '03_수습평가/13_과거_수습평가_기록.md';
const peerCsv = '03_수습평가/06_동료평가_응답시트_양식.csv';
const leaderForm = '03_수습평가/05_리더평가_폼_문항.md';
const kst = (date, time) => (date ? `2026-${date}T${time || '00:00'}+09:00` : '');
const due = (date, time) => (date ? `2026-${date}T${time || '00:00'}` : '');
const lead = '리더';
export const peerRoles = ['같은 팀 동료', '유관 팀 동료'];
export const questionRoles = [lead, ...peerRoles, 'HR'];
export const peerOptions = ['개선이 필요합니다', '잘 모르겠습니다', '훌륭합니다'];
export const reviewOutcomes = ['통과 (정규 전환)', '조건부 통과', '수습 연장', '미전환 (부적합)'];
export const referenceTypes = [
  '초기 목표·업무 근거',
  '30·60일 체크인 요지',
  '근태 확인',
  '최종 발표·참여자 의견',
  '피드백 면담',
  '결과 공유·인사 기록',
];

export function planTimeline(joinedAt, decisionDue, endsOn) {
  const offset = (days) => {
    const date = new Date(joinedAt + 'T12:00:00Z');
    date.setUTCDate(date.getUTCDate() + days);
    return date.toISOString().slice(0, 10);
  };
  return [
    [0, '3주 차 발표 · 초기 목표', '', '발표 일자와 목표를 확인해 기록합니다.'],
    [1, '30일 체크인', offset(29), '적응·지원 요청·다음 확인'],
    [1, '60일 체크인', offset(59), '업무 범위·필요한 지원·평가 일정'],
    [2, '경영지원 근태 확인', '', '확인된 특이사항과 기간을 기록합니다.'],
    [3, '90일 최종 발표', '', '업무 목표·결과·참여자 의견을 기록합니다.'],
    [4, '최종 피드백 면담', decisionDue, '실제 면담 일자는 담당자가 확인합니다.'],
    [5, '결과 공유와 인사 기록 반영', endsOn, '결과 확정 후 담당자가 공유와 반영을 확인합니다.'],
  ].map(([type, title, date, note], i) => ({
    id: `plan-${i}`,
    type: referenceTypes[type],
    title,
    date,
    note,
    status: '예정',
    file: '03_수습평가/02_수습평가_절차와_기준.md',
  }));
}

export function peerQuestions(role) {
  return sourceBook.peerQuestions
    .filter((item) => role === peerRoles[0] || !/^P[23]-/.test(item.id))
    .map((item) => ({ ...item, role, weight: '' }));
}

export const leaderQuestions = sourceBook.leaderQuestions.map((item) => ({
  ...item,
  role: lead,
  weight: '',
}));

const validJob = {
  '교육 운영': '교육 운영',
  'B2B 교육 운영 매니저': '교육 운영',
  'B2B 영업': 'B2B 영업',
  'B2B 영업 매니저': 'B2B 영업',
  마케팅: '마케팅',
  '마케팅 매니저': '마케팅',
};

export function sourcesFor(target, review, includedCases) {
  const goals = (review?.references || []).filter(
    (item) => item.status !== '예정' && [referenceTypes[0], referenceTypes[2]].includes(item.type),
  );
  const past = includedCases
    .filter(
      (item) =>
        item.id !== target.id && item.position === target.position && item.company?.decision,
    )
    .map((item) => ({
      name: `${target.position} 과거 확정 기준 · ${item.id}`,
      file: pastFile,
      kind: 'history',
      text: item.company.criteria
        .filter((q) => q.role === lead)
        .map((q) => q.title)
        .join(' · '),
    }));
  return [
    ...goals.map((item) => ({
      name: item.title,
      text: item.note,
      file: item.file,
      kind: item.type === referenceTypes[2] ? 'attendance' : 'goals',
    })),
    ...(sourceBook.jobSources[validJob[target.position]] || []).map((source, index) => ({
      ...source,
      kind: index === 0 ? 'job' : 'competency',
    })),
    ...past,
    sourceBook.sharedSource,
  ].filter((item) => item.text?.trim());
}

export function normalizeQuestionSource(source) {
  return source.name === '회사 공통 역량 참고' &&
    source.file === '01_채용/03_평가기준/00_공통_평가기준.md'
    ? sourceBook.sharedSource
    : source;
}

function reference(type, title, date, note, status = '완료', file = pastFile) {
  return { id: `${type}-${title}`, type, title, date: due(date).slice(0, 10), status, note, file };
}

function assessment(id, name, role, requested, deadline, response, answers, extras = {}) {
  return {
    id,
    name,
    role,
    requestedAt: kst(...(requested || [])),
    due: due(...(deadline || [])),
    submittedAt: kst(...(response || [])),
    answers: answers || [],
    reminders: [],
    ...(response ? { format: '폼' } : {}),
    ...extras,
  };
}

function historicalCase(spec) {
  const criteria = spec.criteria.map(([title, weight], i) => ({
    ...leaderQuestions.find((item) => item.title === title),
    id: `Q${i + 1}`,
    title,
    role: lead,
    type: 'leaderScore',
    weight: String(weight ?? ''),
    source: '과거 수습평가 기록',
    file: pastFile,
  }));
  return {
    id: spec.id,
    name: spec.name,
    position: spec.position,
    team: spec.team,
    joinedAt: due(spec.joined).slice(0, 10),
    dday: '평가 완료',
    leaderName: spec.leader,
    company: {
      snapshot: true,
      decisionMaker: spec.owner,
      leaderName: spec.leader,
      endsOn: due(spec.end).slice(0, 10),
      decisionDue: due(spec.decisionDue).slice(0, 10),
      sources: [],
      draft: [],
      confirmed: true,
      approver: spec.owner,
      confirmedAt: kst(spec.approval),
      useCutoff: !!spec.cutoff,
      cutoff: String(spec.cutoff || ''),
      cutoffNote: spec.cutoffNote || '',
      criteria: [...criteria, ...peerRoles.flatMap(peerQuestions)],
      evaluators: [
        assessment(
          'leader',
          spec.leader,
          lead,
          null,
          spec.leaderDue,
          spec.leaderResponse,
          spec.leaderAnswers || spec.scores.map((score) => ({ score })),
          {
            opinion: '통과 (정규 전환)',
            overallNote: spec.leaderNote,
            file: spec.leaderSource || pastFile,
          },
        ),
        ...spec.peers,
      ],
      references: [
        reference(
          referenceTypes[0],
          '3주 차 발표에서 정한 초기 목표',
          spec.presentation,
          spec.goals,
        ),
        reference(
          referenceTypes[1],
          '30일 체크인 · 리더 전달 요지',
          spec.checkin[0][0],
          spec.checkin[0][1],
        ),
        reference(
          referenceTypes[1],
          '60일 체크인 · 리더 전달 요지',
          spec.checkin[1][0],
          spec.checkin[1][1],
        ),
        reference(
          referenceTypes[3],
          '최종 발표',
          spec.finalPresentation[0],
          spec.finalPresentation[1],
        ),
        reference(referenceTypes[4], '피드백 면담', spec.feedback, ''),
        reference(referenceTypes[5], '정규 전환 처리', spec.converted, ''),
      ],
      analysis: '',
      decision: {
        owner: spec.owner,
        outcome: spec.outcome,
        note: spec.decisionNote || '',
        at: kst(spec.decisionDate),
        followup: spec.followup || '',
        date: spec.followDate ? due(spec.followDate).slice(0, 10) : '',
      },
      criteriaHistory: [
        { version: 1, approver: spec.owner, at: kst(spec.approval), items: criteria },
      ],
    },
  };
}

const activeCriteria = [
  ['교육 운영 품질', 30],
  ['고객사 커뮤니케이션', 25],
  ['일정 · 우선순위 관리', 20],
  ['학습 속도', 15],
  ['팀 협업', 10],
].map(([title, weight], index) => ({
  id: `Q${index + 1}`,
  role: lead,
  title,
  type: 'leaderScore',
  weight: String(weight),
  source: '채다온 수습평가 진행기록',
  file: activeFile,
}));

const peerAnswers = {
  'P0-2': {
    comment: '버디로서 9~11월 과정 운영을 함께 함',
  },
  'P1-1': {
    choice: '훌륭합니다',
    comment: '고객사 안내 순서를 표로 정리해 와서 설명이 빠르다',
  },
  'P1-2': {
    choice: '훌륭합니다',
    comment: '강사님께 일정 변경을 부탁할 때 사정을 먼저 묻는다',
  },
  'P1-3': {
    choice: '개선이 필요합니다',
    comment: '강사 안내 메일 날짜 오류를 혼자 고치려다 반나절이 지나 팀이 늦게 알았다',
  },
  'P1-4': {
    choice: '훌륭합니다',
    comment: '보고서 초안 피드백을 받은 다음 날 고친 판을 보냈다',
  },
  'P1-5': {
    choice: '훌륭합니다',
    comment: '교육 운영 절차를 지킨다',
  },
  'P1-6': {
    choice: '훌륭합니다',
    comment: '목요일 출근과 재택 때 연락이 잘 닿는다',
  },
  'P1-7': {
    choice: '훌륭합니다',
    comment: '10월에는 과정 두 개를 혼자 운영했다',
  },
  'P1-8': {
    choice: '훌륭합니다',
    comment: '처음보다 팀 회의에서 의견을 많이 낸다',
  },
  'P1-9': {
    choice: '잘 모르겠습니다',
    comment: '아직 맡은 일 밖의 일을 볼 여유는 없어 보였다',
  },
  'P2-1': {
    score: '4',
    comment: '과정 목적을 고객사 요구서 기준으로 이해한다',
  },
  'P2-2': {
    score: '4',
    comment: '안내 메일과 출결 정리는 기한 안에 끝냈다',
  },
  'P2-3': {
    score: '4',
    comment: '결과 보고서는 쓸 수 있는 수준이고 양식이 깔끔하다',
  },
  'P2-4': {
    score: '3',
    comment: '10월 말 두 과정 준비가 겹친 주에 결과 보고서가 하루 늦었다',
  },
  'P2-5': {
    score: '4',
    comment: '공용 일정표를 만들어 팀이 같이 쓰게 됐다',
  },
  'P3-1': {
    comment: '혼자 운영한 두 과정을 큰 문제 없이 마쳤다',
  },
  'P3-2': {
    comment: '여러 과정이 겹칠 때 일정 조정을 먼저 꺼내지 못하면 어려울 수 있다',
  },
  'P3-3': {
    comment: '견적과 계약 변경은 아직 혼자 맡기 이르다',
  },
  'P4-1': {
    comment: '일정표와 체크리스트를 먼저 만들어 팀이 같이 쓰게 한다',
  },
  'P4-2': {
    comment: '막히면 30분 안에 묻기',
  },
};

const ongoing = {
  id: 'E-15',
  name: '채다온',
  position: '교육 운영',
  team: '영업본부 · 교육운영팀',
  joinedAt: '2026-09-01',
  dday: '근거 모으기 · 11.23 자료 기준',
  leaderName: '오태경',
  company: {
    snapshot: true,
    asOf: '2026-11-23T18:00:00+09:00',
    leaderName: '오태경',
    decisionMaker: '오태경',
    endsOn: '2026-11-29',
    decisionDue: '2026-11-27',
    sources: [],
    draft: [],
    confirmed: true,
    confirmedAt: kst('11-12'),
    approver: '오태경',
    useCutoff: false,
    cutoff: '',
    cutoffNote:
      '사례 기록은 비중을 곱한 참고 점수를 언급합니다. 리더 미회신이며 공식 환산 점수는 비어 있습니다.',
    criteria: [...activeCriteria, ...peerRoles.flatMap(peerQuestions)],
    evaluators: [
      assessment('leader', '오태경', lead, ['11-16'], ['11-26', '18:00']),
      assessment(
        'peer-team',
        '류하은',
        peerRoles[0],
        ['11-16'],
        ['11-20', '15:00'],
        ['11-20', '14:40'],
        peerQuestions(peerRoles[0]).map((q) => peerAnswers[q.id] || {}),
        { file: peerCsv },
      ),
      assessment('peer-cross', '반시우', peerRoles[1], ['11-16'], ['11-20', '15:00'], null, [], {
        reminders: [kst('11-23', '09:30')],
      }),
    ],
    references: [
      reference(
        referenceTypes[0],
        '3주 차 발표 · 초기 목표와 결과',
        '09-18',
        '10월 말까지 교육 과정 2개 독립 운영(달성) · 고객사별 교육 결과 보고서 양식 정리(검토 대기) · 팀 운영 일정표를 공용 시트로 이전(달성).',
        '완료',
        activeFile,
      ),
      reference(
        referenceTypes[0],
        '채용에서 수습으로 넘긴 확인 항목',
        '07-30',
        '여러 과정 동시 운영 시 일정·우선순위, 결과 보고서 완성도와 수치 활용, 영업과 맞물리는 업무 범위.',
        '완료',
        activeFile,
      ),
      reference(
        referenceTypes[1],
        '30일 체크인 · 리더 전달 요지',
        '09-30',
        '일상 업무는 익혔으나 업무별 OJT와 운영 이력의 위치를 확인할 지원이 필요.',
        '완료',
        activeFile,
      ),
      reference(
        referenceTypes[1],
        '60일 체크인 · 리더 전달 요지',
        '10-30',
        '교육 과정 2개를 독립 운영. 영업 정산 동행을 제안했으며 자료 기준일에 미완료.',
        '완료',
        activeFile,
      ),
      reference(
        referenceTypes[2],
        '경영지원 근태 확인',
        '11-19',
        '사전 공유된 지각 1회. 특이사항 없음.',
        '완료',
        activeFile,
      ),
      reference(
        referenceTypes[3],
        '90일 최종 발표',
        '11-25',
        '표준 5블록 발표. 자료 기준일에는 참여자 의견 없음.',
        '예정',
        activeFile,
      ),
      reference(referenceTypes[4], '최종 피드백 면담', '11-27', '', '예정', activeFile),
      reference(referenceTypes[5], '결과 공유와 기록', '11-27', '', '예정', activeFile),
    ],
    analysis: '',
    decision: null,
    criteriaHistory: [{ version: 1, approver: '오태경', at: kst('11-12'), items: activeCriteria }],
  },
};

export const companyTargets = [
  ongoing,
  historicalCase({
    id: 'E-14',
    name: '엄소이',
    position: '교육 운영',
    team: '영업본부 · 교육운영팀',
    joined: '07-13',
    end: '10-10',
    decisionDue: '10-08',
    leader: '오태경',
    owner: '오태경',
    approval: '09-11',
    criteria: leaderQuestions.map((item) => [item.title]),
    scores: [4, 3, 4, 4, 4],
    leaderAnswers: [
      {
        score: 4,
        comment: '8월 보조 운영과 9월 단독 운영을 마쳤고 안내 메일 템플릿 4종을 팀이 쓰고 있다',
      },
      {
        score: 3,
        comment: '운영 순서는 빨리 익혔으나 교육 결과를 숫자로 해석하는 부분은 내가 보완했다',
      },
      {
        score: 4,
        comment: '고객사 요구가 교육 1주 전에 바뀌었을 때도 일정을 다시 짜서 먼저 알렸다',
      },
      {
        score: 4,
        comment: '변경 사항을 팀 스페이스에 바로 공유한다. 고객사 메일은 한 번 더 다듬으면 좋겠다',
      },
      { score: 4, comment: '내년 상반기에는 과정 두 개를 동시에 맡길 수 있다고 본다' },
    ],
    leaderSource: '03_수습평가/05_리더평가_응답시트_양식.csv',
    leaderDue: ['10-06', '18:00'],
    leaderResponse: ['10-07', '23:10'],
    leaderNote:
      '고객사 요구가 바뀌어도 운영을 멈추지 않았다. 교육 결과를 숫자로 정리하는 힘은 더 길러야 한다.',
    peers: [
      assessment('peer-team', '류하은', peerRoles[0], null, null, null, [], {
        archivedResponse: true,
      }),
      assessment(
        'peer-cross',
        '길태오',
        peerRoles[1],
        null,
        ['09-29', '15:00'],
        ['09-29', '17:30'],
      ),
    ],
    presentation: '07-31',
    goals: '8월 과정 1개 운영 보조, 9월 과정 1개 독립 운영, 고객사 교육 안내 메일 템플릿 정리.',
    checkin: [
      ['08-11', '버디 지정 요청 후 8월 13일 지정 완료.'],
      ['09-10', '고객사 요구 변경 마감일을 영업팀과 검토.'],
    ],
    finalPresentation: ['10-06', '표준 5블록 발표, 참여자 6명.'],
    outcome: reviewOutcomes[0],
    decisionDate: '10-08',
    feedback: '10-08',
    converted: '10-12',
  }),
  historicalCase({
    id: 'E-29',
    name: '천예준',
    position: '교육 콘텐츠 기획',
    team: '플랫폼본부 · 콘텐츠팀',
    joined: '08-10',
    end: '11-07',
    decisionDue: '11-06',
    leader: '진소율',
    owner: '석도윤',
    approval: '10-15',
    criteria: [
      ['콘텐츠 완성도', 30],
      ['일정 준수', 25],
      ['피드백 반영', 20],
      ['협업', 15],
      ['도구 활용', 10],
    ],
    scores: [4, 3, 3, 4, 5],
    cutoff: 75,
    cutoffNote: '60점 미만 항목이 있으면 연장 논의',
    leaderDue: ['11-03', '18:00'],
    leaderResponse: ['11-04', '10:20'],
    peers: [
      ['설아인', 0],
      ['방규리', 0],
      ['하윤재', 1],
    ].map(([name, role], i) =>
      assessment(`peer-${i}`, name, peerRoles[role], null, null, null, [], {
        archivedResponse: true,
      }),
    ),
    presentation: '08-28',
    goals: '신규 과정 교안 2개 차시 기획, 체크리스트로 콘텐츠 독립 검수.',
    checkin: [
      ['09-08', '팀 검수 기준 재정리.'],
      ['10-08', '교안 일정 지연과 영상 촬영 일정 조율 지원.'],
    ],
    finalPresentation: ['11-02', '표준 5블록 발표.'],
    outcome: reviewOutcomes[1],
    decisionDate: '11-05',
    feedback: '11-06',
    converted: '11-09',
    decisionNote: '12월 신규 과정의 교안 마감이 중요하며 일정 준수와 피드백 반영이 모두 3점.',
    followup:
      '교안 일정표를 매주 팀에 공유\n검수 의견을 반영한 결과를 다음 검수 전에 한 장으로 정리',
    followDate: '12-18',
  }),
  historicalCase({
    id: 'E-23',
    name: '맹지오',
    position: '백엔드 개발',
    team: '플랫폼본부 · 개발팀',
    joined: '07-01',
    end: '09-28',
    decisionDue: '09-23',
    leader: '용건우',
    owner: '석도윤',
    approval: '09-02',
    criteria: [
      ['코드 품질', 20],
      ['리뷰 반영', 20],
      ['일정 추정', 15],
      ['장애 대응', 15],
      ['협업', 15],
      ['도메인 이해', 15],
    ],
    scores: [4, 4, 3, 4, 5, 3],
    cutoff: 80,
    leaderDue: ['09-21', '18:00'],
    leaderResponse: ['09-21', '17:50'],
    leaderNote: '코드 리뷰 반영과 팀 간 연동이 강점이며 작업 기간 추정을 보완할 필요.',
    peers: [
      ['제하준', 0],
      ['하윤재', 0],
      ['도해솔', 1],
    ].map(([name, role], i) =>
      assessment(`peer-${i}`, name, peerRoles[role], null, null, null, [], {
        archivedResponse: true,
      }),
    ),
    presentation: '07-17',
    goals: '결제 알림 API 개선 건 독립 배포, 9월부터 장애 대응 당번 참여.',
    checkin: [
      ['07-30', '코드 리뷰 지연으로 리뷰 담당을 지정.'],
      ['08-28', '노후 운영 문서 때문에 당번 첫 주 동행 지원.'],
    ],
    finalPresentation: ['09-16', '팀 정기 기술 공유 세션으로 대체.'],
    outcome: reviewOutcomes[0],
    decisionDate: '09-22',
    feedback: '09-23',
    converted: '09-28',
  }),
];

export const hrEvidence = {
  id: 'HR-attendance',
  role: 'HR',
  title: '근태와 기록 확인',
  type: 'text',
  question:
    '경영지원이 확인한 근태 특이사항과 확인일을 기록해 주세요. 평가 점수에는 반영하지 않습니다.',
  source: '수습평가 절차와 기준',
  file: '03_수습평가/02_수습평가_절차와_기준.md',
};

export const formReferences = [
  leaderForm,
  sourceBook.milestoneForms.file,
  '03_수습평가/14_수습체크인_기록.md',
];
