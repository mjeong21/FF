// Overview(통합 HR AI 운영 현황) 데모용 초기 데이터 — 업무 항목(hr_work_items) 128건을 오늘 날짜 기준으로 만든다.
// 화면 지표가 이 데이터에서 그대로 계산되도록 수를 맞췄다 (server/overviewService.js 의 집계 규칙과 짝):
//   HR 검토 대기 14 = 채용 5 · 온보딩 3 · 수습평가 2 · 원온원 2 · 오프보딩 2
//   현업 리더 판단 대기 7 = 채용 4 · 수습평가 2 · 오프보딩 1
//   AI 분석 자동화 처리 128 = 대기 21 + 완료 107 (모두 최근 30일 안에 AI 가 만든 초안)
//   주간 완료율 92% = 최근 7일 기한 도래 25건 가운데 기한 내 완료 23건 (나머지 2건은 기한이 지난 대기 건)
// 인물 · 안건은 모두 가상 예시다.
import { localDate } from './onboardingSeed.js';

const day = (now, offset) => {
  const d = new Date(now);
  d.setDate(d.getDate() + offset);
  return d;
};
const at = (now, offset, hour) => {
  const d = day(now, offset);
  d.setHours(hour, 0, 0, 0);
  return d.toISOString();
};

export const MISSION_PATH = {
  recruiting: '/recruiting',
  onboarding: '/onboarding',
  probation: '/probation',
  'one-on-one': '/one-on-one',
  offboarding: '/offboarding',
};

// [미션, 단계, 대상/안건, 설명, AI 상태, 필요한 의사결정, 바로가기 문구, 기한(오늘 기준 일수), 경로(생략하면 미션 화면)]
const PENDING = [
  // ── HR 검토 대기 14 ──
  [
    'recruiting',
    'hr_review',
    '김도현 · Senior Product Designer',
    'JD 적합도 92점 · 필수 요건 5/5 충족',
    'AI 분석 완료',
    'HR 검토 대기',
    '검토하기',
    0,
  ],
  [
    'recruiting',
    'hr_review',
    '박서윤 · Backend Engineer',
    'JD 적합도 84점 · 필수 요건 4/5 충족',
    'AI 분석 완료',
    'HR 검토 대기',
    '검토하기',
    0,
  ],
  [
    'recruiting',
    'hr_review',
    '이준호 · B2B 영업 매니저',
    '근거를 찾지 못한 기준 2개 → 면접 질문 초안 생성',
    'AI 질문 초안',
    'HR 검토 대기',
    '검토하기',
    1,
  ],
  [
    'recruiting',
    'hr_review',
    '최하은 · 마케팅 매니저',
    'JD 적합도 78점 · 포트폴리오 확인 필요',
    'AI 분석 완료',
    'HR 검토 대기',
    '검토하기',
    2,
  ],
  [
    'recruiting',
    'hr_review',
    '정우성 · Data Analyst',
    'JD 적합도 71점 · 필수 요건 3/5 충족',
    'AI 분석 완료',
    'HR 검토 대기',
    '검토하기',
    -1,
  ],
  [
    'onboarding',
    'hr_review',
    '김민재 · 체크리스트 진행 지연',
    '입사 5일차 완료율 35% · 보안 서약서 미서명',
    'AI 지연 감지',
    'HR 확인 필요',
    '진행률 보기',
    0,
    '/onboarding/progress',
  ],
  [
    'onboarding',
    'hr_review',
    '12월 입사자 3명 온보딩 체크리스트 초안',
    '직무 · 입사일 기준 항목 자동 생성',
    'AI 초안 생성',
    'HR 검토 대기',
    '검토하기',
    2,
    '/onboarding/progress',
  ],
  [
    'onboarding',
    'hr_review',
    '자주 묻는 질문 가이드 보강 제안',
    '최근 30일 HR 전달 질문에서 뽑은 보강 후보 4건',
    'AI 분석 완료',
    'HR 검토 대기',
    '질문 순위 보기',
    3,
    '/onboarding/faq',
  ],
  [
    'probation',
    'hr_review',
    '한지민 · Frontend Engineer (수습 3개월)',
    '포지션별 평가 질문 초안 12문항',
    'AI 초안 생성',
    'HR 확정 필요',
    '기준 확정',
    1,
  ],
  [
    'probation',
    'hr_review',
    '오세훈 · 교육 운영 (수습 3개월)',
    '동료 평가 4건 취합 · 기록 부족 항목 1개',
    'AI 요약 완료',
    'HR 검토 대기',
    '검토하기',
    3,
  ],
  [
    'one-on-one',
    'hr_review',
    '프로덕트팀 11월 1:1 반복 이슈 리포트',
    "면담 18건 분석 · '배포 병목' 키워드 7회",
    'AI 분석 완료',
    '후속 과제 등록',
    '인사이트 보기',
    0,
  ],
  [
    'one-on-one',
    'hr_review',
    '영업본부 12월 면담 차기 질문 추천',
    '지난 면담에서 끝나지 않은 일 5건 반영',
    'AI 질문 초안',
    'HR 검토 대기',
    '검토하기',
    4,
  ],
  [
    'offboarding',
    'hr_review',
    '11월 퇴사 인터뷰 사유 분류',
    '인터뷰 2건 · 주된 사유 후보 「커리어 성장」',
    'AI 분류 완료',
    'HR 분류 확인',
    '분류 확인',
    -2,
  ],
  [
    'offboarding',
    'hr_review',
    '인수인계 체크리스트 초안 · 플랫폼개발팀',
    '담당 업무 9건 · 미지정 3건',
    'AI 초안 생성',
    'HR 검토 대기',
    '검토하기',
    5,
  ],
  // ── 현업 리더 판단 대기 7 ──
  [
    'recruiting',
    'leader_decision',
    '강민서 · Senior Product Designer',
    'HR 서류 검토 완료 · 1차 면접 대상 추천',
    'AI 분석 완료',
    '리더 채용 판단',
    '판단 입력',
    0,
  ],
  [
    'recruiting',
    'leader_decision',
    '윤채원 · Backend Engineer',
    'HR 서류 검토 완료 · 확인할 점 2개',
    'AI 분석 완료',
    '리더 채용 판단',
    '판단 입력',
    1,
  ],
  [
    'recruiting',
    'leader_decision',
    '임도윤 · B2B 영업 매니저',
    'HR 서류 검토 완료 · 면접 질문 6개 준비',
    'AI 질문 초안',
    '리더 채용 판단',
    '판단 입력',
    2,
  ],
  [
    'recruiting',
    'leader_decision',
    '서지우 · 마케팅 매니저',
    'HR 서류 검토 완료 · 필수 요건 5/5 충족',
    'AI 분석 완료',
    '리더 채용 판단',
    '판단 입력',
    3,
  ],
  [
    'probation',
    'leader_decision',
    '정민우 · Data Analyst (수습 3개월)',
    '동료 · 리더 평가 취합 및 AI 요약 완료',
    'AI 요약 완료',
    '리더 최종 판단',
    '판단 입력',
    1,
  ],
  [
    'probation',
    'leader_decision',
    '배수아 · Product Manager (수습 3개월)',
    '평가 5건 취합 · 항목별 근거 초안 완료',
    'AI 요약 완료',
    '리더 최종 판단',
    '판단 입력',
    4,
  ],
  [
    'offboarding',
    'leader_decision',
    '4분기 퇴사 인터뷰 조직 개선 보고서',
    '온보딩 초기 적응 및 커리어 패스 이슈 도출',
    'AI 초안 생성',
    '리더 전달 대기',
    '보고서 검토',
    2,
  ],
];

// 완료 107건: [미션, 건수, 안건 틀, AI 상태]
const DONE = [
  [
    'recruiting',
    52,
    (n) => `지원자-P0${(n % 3) + 1}-${String(100 + n).padStart(3, '0')} · 서류 적합성 분석`,
    'AI 분석 완료',
  ],
  [
    'onboarding',
    18,
    (n) => `구성원-${String(20 + n).padStart(2, '0')} · 온보딩 체크리스트 생성`,
    'AI 초안 생성',
  ],
  [
    'probation',
    12,
    (n) => `구성원-${String(40 + n).padStart(2, '0')} · 수습 평가 근거 취합`,
    'AI 요약 완료',
  ],
  [
    'one-on-one',
    17,
    (n) => `구성원-${String(60 + n).padStart(2, '0')} · 1:1 면담 기록 요약`,
    'AI 요약 완료',
  ],
  [
    'offboarding',
    8,
    (n) => `퇴사 인터뷰-${String(n + 1).padStart(2, '0')} · 사유 분류`,
    'AI 분류 완료',
  ],
];
const ON_TIME_THIS_WEEK = 23; // 최근 7일 기한 도래 건 가운데 기한 내 완료
// 107건 가운데 23건을 미션에 고르게 퍼지도록 일정한 간격으로 고른다
const WEEK_SLOTS = new Set(
  Array.from({ length: ON_TIME_THIS_WEEK }, (_, i) => Math.floor((i * 107) / ON_TIME_THIS_WEEK)),
);

// 미션 화면의 기록과 짝인 항목 — 그 화면에서 검토 · 판단하면 이 항목의 단계가 함께 바뀐다 (overviewService.syncLinked)
export const SEED_SOURCE_REF = {
  '김도현 · Senior Product Designer': 'recruiting_candidates:C-1042',
  '정민우 · Data Analyst (수습 3개월)': 'probation_targets:P-201',
};

export function buildOverviewSeed(now = new Date()) {
  const items = PENDING.map(
    ([mission, stage, subject, detail, aiStatus, decision, action, due, path], i) => ({
      id: `wi-p${String(i + 1).padStart(2, '0')}`,
      mission,
      stage,
      subject,
      detail,
      ai_status: aiStatus,
      decision_label: decision,
      action_label: action,
      path: path ?? MISSION_PATH[mission],
      due_date: localDate(day(now, due)),
      ai_generated_at: at(now, Math.min(due, 0) - 1 - (i % 3), 9 + (i % 8)),
      completed_at: null,
      source_ref: SEED_SOURCE_REF[subject] ?? null,
    }),
  );

  let n = 0;
  for (const [mission, count, subjectOf, aiStatus] of DONE) {
    for (let k = 0; k < count; k++, n++) {
      // 23건은 최근 7일(오늘 포함) 안에 기한이 온 건, 나머지는 8~20일 전
      const thisWeek = WEEK_SLOTS.has(n);
      const dueOffset = thisWeek ? -(n % 7) : -(8 + (n % 13));
      items.push({
        id: `wi-d${String(n + 1).padStart(3, '0')}`,
        mission,
        stage: 'done',
        subject: subjectOf(k),
        detail: 'HR · 리더 검토 완료',
        ai_status: aiStatus,
        decision_label: '검토 완료',
        action_label: '보기',
        path: MISSION_PATH[mission],
        due_date: localDate(day(now, dueOffset)),
        ai_generated_at: at(now, dueOffset - 2, 9 + (n % 8)),
        completed_at: at(now, dueOffset - 1, 10 + (n % 7)), // 기한 하루 전에 완료
        source_ref: null,
      });
    }
  }
  return items;
}
