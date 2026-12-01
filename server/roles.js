// 서버 역할 확인 1단계. 설계: docs/jobs-design.md 7절
// 요청 헤더 x-hr-role (hr | leader | newhire) 를 보고 그 동작에 허용된 역할인지 확인한다.
// 로그인이 없어 헤더는 누구나 바꿀 수 있다 — 보안이 아니라 화면 실수 방지와 기록용이다.
//   헤더 없음            통과 (지금 화면이 보내지 않는다). HR_ROLE_ENFORCE=true 이거나 strict 규칙이면 403
//   허용된 역할          통과
//   허용되지 않은 역할    403 forbidden_role
import { ApiError } from './overviewService.js';

export const ROLES = ['hr', 'leader', 'newhire'];
const LABEL = { hr: 'HR 담당자', leader: '현업 리더', newhire: '신규 입사자' };

const HR = ['hr'];
const LEADER = ['leader'];
const WORK = ['hr', 'leader'];

/** [메서드, 경로 정규식, 허용 역할, { strict }] — 위에서부터 처음 맞는 규칙을 쓴다. 조회(GET)는 원문 보기만 확인한다 */
const RULES = [
  ['GET', /^\/api\/recruiting\/resumes\/[^/]+\/original$/, HR, { strict: true }],
  ['PATCH', /^\/api\/recruiting\/jobs\/[^/]+$/, HR],
  ['POST', /^\/api\/recruiting\/(resumes|analyze)$/, HR],
  ['PATCH', /^\/api\/recruiting\/resumes\/[^/]+$/, HR],
  ['POST', /^\/api\/recruiting\/resumes\/[^/]+\/mask-confirm$/, HR],
  // 지원자: 메모·전환에 따라 HR 또는 리더 — 어느 쪽인지는 본문을 봐야 해서 missionService 가 마저 확인한다
  ['PATCH', /^\/api\/recruiting\/candidates\/[^/]+$/, WORK],
  ['POST', /^\/api\/probation\/targets\/[^/]+\/criteria\/(regenerate|confirm)$/, HR],
  ['POST', /^\/api\/probation\/targets\/[^/]+\/decision$/, LEADER],
  ['POST', /^\/api\/one-on-one\/(sync|actions)$/, HR],
  ['PATCH', /^\/api\/one-on-one\/actions\/[^/]+$/, WORK],
  ['PATCH', /^\/api\/offboarding\/report$/, HR],
  ['POST', /^\/api\/offboarding\/report\/deliver$/, HR],
  ['POST', /^\/api\/onboarding\/questions\/[^/]+\/answer$/, HR],
  ['POST', /^\/api\/onboarding\/remind$/, HR],
  ['POST', /^\/api\/onboarding\/(ask|checklist)$/, ['hr', 'newhire']],
  ['POST', /^\/api\/(overview|missions)\/reset$/, HR],
  ['POST', /^\/api\/jobs\/[^/]+\/(cancel|retry)$/, HR],
  ['POST', /^\/api\/cron\/[^/]+\/run$/, HR],
];

export const ruleFor = (method, path) => {
  const hit = RULES.find(([m, re]) => m === method && re.test(path));
  return hit ? { allowed: hit[2], strict: Boolean(hit[3]?.strict) } : null;
};

/**
 * @returns {{ role: string | null, checked: boolean }} checked = 역할 규칙이 있는 동작이었다
 * @throws ApiError 403 forbidden_role
 */
export function checkRole(req, path, env = process.env) {
  const raw = String(req.headers['x-hr-role'] ?? '')
    .trim()
    .toLowerCase();
  const role = raw || null;
  const rule = ruleFor(req.method, path);
  if (!rule) return { role: ROLES.includes(role) ? role : null, checked: false };
  const names = rule.allowed.map((r) => LABEL[r]).join(' · ');
  if (!role) {
    if (rule.strict || env.HR_ROLE_ENFORCE === 'true')
      throw new ApiError(403, 'forbidden_role', `x-hr-role 헤더가 필요합니다 (${names})`);
    return { role: null, checked: true };
  }
  if (!rule.allowed.includes(role))
    throw new ApiError(403, 'forbidden_role', `${names}만 할 수 있는 동작입니다`);
  return { role, checked: true };
}
