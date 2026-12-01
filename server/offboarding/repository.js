import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 퇴사 기록 저장소 — 지금은 노션 구조를 본뜬 로컬 파일을 읽는다.
 * 노션 API 로 바꿀 때는 이 파일의 listRecords / getInterviewSummary 만 교체한다.
 *
 * 개인정보 원칙
 * - AI 와 화면에는 이름을 내보내지 않는다 (퇴사자 = 기록 ID, 언급된 사람 = 역할 이름)
 * - 인터뷰는 리더에게 공유되는 「정리본」만 읽는다. 원문 · HR 준비 메모는 다루지 않는다
 * - 「퇴직사유」(고용보험 신고용 분류)는 실제 퇴사 이유가 아니므로 내보내지 않는다
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(here, 'data');

async function readJson(file) {
  return JSON.parse(await readFile(path.join(DATA_DIR, file), 'utf8'));
}

function tenure(joinedAt, exitDate) {
  const a = new Date(joinedAt);
  const b = new Date(exitDate);
  let months = (b.getFullYear() - a.getFullYear()) * 12 + (b.getMonth() - a.getMonth());
  if (b.getDate() + 1 < a.getDate()) months -= 1;
  const y = Math.floor(months / 12);
  const m = months % 12;
  return [y ? `${y}년` : '', m ? `${m}개월` : ''].filter(Boolean).join(' ') || '1개월 미만';
}

/** 이름 → 역할 치환 (긴 이름부터 바꿔 부분 일치 오류를 막는다) */
async function buildAnonymizer() {
  const { records } = await readJson('resignees.json');
  const { aliases } = await readJson('people.json');
  const map = { ...aliases };
  for (const r of records) map[r.name] = '퇴사자';
  const names = Object.keys(map).sort((x, y) => y.length - x.length);
  return (text) => names.reduce((t, n) => t.split(n).join(map[n]), text);
}

/** 화면 · 에이전트용 기록 목록 (이름 제외) */
export async function listRecords() {
  const { records } = await readJson('resignees.json');
  return records.map((r) => ({
    id: r.id,
    division: r.division,
    team: r.team,
    position: r.position,
    employmentType: r.employmentType,
    joinedAt: r.joinedAt,
    exitDate: r.exitDate,
    tenure: tenure(r.joinedAt, r.exitDate),
    endType: r.endType,
    hasInterview: Boolean(r.interview),
    interviewDate: r.interview?.date ?? null,
  }));
}

/** 익명화된 인터뷰 정리본. 인터뷰가 없으면 null */
export async function getInterviewSummary(recordId) {
  const { records } = await readJson('resignees.json');
  const record = records.find((r) => r.id === recordId);
  if (!record) throw new Error(`기록을 찾을 수 없습니다: ${recordId}`);
  if (!record.interview) return null;
  const raw = await readFile(path.join(DATA_DIR, 'interviews', record.interview.file), 'utf8');
  const anonymize = await buildAnonymizer();
  // 파일 머리의 출처 메모(> 로 시작하는 줄)는 분석 대상이 아니므로 뺀다
  const body = raw
    .split('\n')
    .filter((line) => !line.startsWith('>'))
    .join('\n')
    .trim();
  return anonymize(body);
}

/** 인용문 검증용: 공백 · 따옴표 · 괄호를 지운 비교 문자열 */
export const normalizeForQuote = (s) => s.replace(/[\s「」『』"'“”‘’()（）.,·…]/g, '');
