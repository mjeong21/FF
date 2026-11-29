// 입사자 · 1주차 체크리스트 예시 데이터. Supabase 테이블이 비어 있을 때 한 번 넣고, Supabase 를 못 쓸 때는 메모리에서 쓴다.
// 인물과 항목은 화면 시안용 가상 예시다 (데이터팩의 56항목 체크리스트와는 아직 맞추지 않았다).
export const CURRENT_HIRE_ID = 'H-01';

const ITEMS = [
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
];

// day = 입사 며칠째인지, done = 앞에서부터 완료한 항목 수
const HIRES = [
  { id: 'H-01', name: '이수진', team: '플랫폼개발팀 · Backend', day: 4, done: 12 },
  { id: 'H-02', name: '최유진', team: '프로덕트팀 · Designer', day: 5, done: 18 },
  { id: 'H-03', name: '김민재', team: '비즈니스운영팀 · Ops', day: 5, done: 7 },
  { id: 'H-04', name: '정다은', team: '데이터비즈니스팀 · Analyst', day: 3, done: 15 },
  { id: 'H-05', name: '박준형', team: '플랫폼개발팀 · Frontend', day: 4, done: 14 },
  { id: 'H-06', name: '한소희', team: '피플팀 · People Partner', day: 5, done: 16 },
];

export const localDate = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function buildSeed(now = new Date()) {
  const items = ITEMS.map((label, i) => ({ id: `chk-${i + 1}`, label, sort_order: i + 1 }));
  const hires = HIRES.map((h, i) => {
    const start = new Date(now);
    start.setDate(start.getDate() - (h.day - 1));
    return {
      id: h.id,
      name: h.name,
      team: h.team,
      start_date: localDate(start),
      reminded_at: null,
      sort_order: i + 1,
    };
  });
  const progress = HIRES.flatMap((h) =>
    items.map((it, i) => ({
      id: `${h.id}:${it.id}`,
      hire_id: h.id,
      item_id: it.id,
      done: i < h.done,
      updated_at: now.toISOString(),
    })),
  );
  return { hires, items, progress };
}
