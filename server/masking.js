// 이력서 본문 가림 규칙 (순수 함수). 설계: docs/jobs-design.md 4-2
// 기준: 데이터팩 00_공통/05_AI_사용_보안_가이드.md 2부 3절 — AI 에 넣기 전에
//   연락처 · 이메일 · 주소 · 주민번호는 지우고, 연봉 · 처우는 상태만 남기고, 이름은 번호로 바꾼다.
// 회사 · 학교 이름 같은 고유명사는 규칙으로 다 잡지 못한다. 그래서 HR 담당자의 «가림 확인»을 거쳐야 분석한다.

const SIDO =
  '서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주|충청북도|충청남도|전라북도|전라남도|경상북도|경상남도';

/** 개인정보 종류별 패턴. 앞의 것이 먼저 잡는다 (주민번호 숫자를 전화번호로 잘못 잡지 않게) */
const PII = [
  ['rrn', /\d{6}\s?[-–]\s?[1-4]\d{6}(?!\d)/g],
  ['email', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g],
  [
    'phone',
    /(?:\+82[-.\s]?)?\(?0?1[016789]\)?[-.\s]?\d{3,4}[-.\s]?\d{4}(?!\d)|\(?0\d{1,2}\)?[-.\s]\d{3,4}[-.\s]\d{4}(?!\d)/g,
  ],
  [
    'address',
    new RegExp(
      // 시·도 + 시·군·구 + 나머지 (줄 끝이나 구분 기호 전까지)
      `(?:${SIDO})[가-힣]*\\s+[가-힣]+(?:시|군|구)(?:[ \\t]+[^\\n,;|/)]+)?`,
      'g',
    ),
  ],
];
/** 「주소: …」처럼 이름표가 붙은 줄은 값 전체를 주소로 본다 */
const ADDRESS_LABEL = /(^|\n)([ \t]*(?:현?\s*주소|거주지|Address)[ \t]*[:：][ \t]*)([^\n]+)/gi;
const SALARY_LINE =
  /^.*(?:희망\s*연봉|현재\s*연봉|최종\s*연봉|연봉|처우|급여|salary).*(?:\d|만\s*원|억|협의).*$/gim;

const MARK = {
  rrn: '[주민번호 가림]',
  email: '[연락처 가림]',
  phone: '[연락처 가림]',
  address: '[주소 가림]',
  manual: '[가림]',
};
const tag = (n) => `⟦PII:${n}⟧`;

/** 겹치지 않는 개인정보 자리를 앞에서부터 찾는다 */
function findSpans(text, extra = []) {
  const spans = [];
  const add = (start, end, kind) => {
    if (end <= start || spans.some((s) => start < s.end && end > s.start)) return;
    spans.push({ start, end, kind });
  };
  for (const literal of extra) {
    if (!literal) continue;
    for (let at = text.indexOf(literal); at >= 0; at = text.indexOf(literal, at + literal.length))
      add(at, at + literal.length, 'manual');
  }
  for (const m of text.matchAll(ADDRESS_LABEL)) {
    const start = m.index + m[1].length + m[2].length;
    add(start, start + m[3].trimEnd().length, 'address');
  }
  for (const [kind, re] of PII)
    for (const m of text.matchAll(re)) add(m.index, m.index + m[0].trimEnd().length, kind);
  return spans.sort((a, b) => a.start - b.start);
}

/** 가림 뒤에도 남아 있는 개인정보 종류 (주민번호 · 이메일 · 전화). 비어 있어야 저장한다 */
export function findLeftover(text) {
  return PII.filter(([kind]) => kind !== 'address')
    .filter(([, re]) => new RegExp(re.source, re.flags).test(text))
    .map(([kind]) => kind);
}

/** 파일 이름이나 본문 머리에서 지원자 이름을 찾는다. 못 찾으면 null */
export function guessName(fileName = '', text = '') {
  const fromFile = fileName
    .replace(/\.[A-Za-z0-9]+$/, '')
    .match(
      /(?:resume|이력서|cv|지원서)[\s_-]*([가-힣]{2,4})|([가-힣]{2,4})[\s_-]*(?:resume|이력서|cv|지원서)/i,
    );
  if (fromFile) return fromFile[1] ?? fromFile[2];
  const fromText = text.slice(0, 400).match(/(?:성명|이름|Name)\s*[:：]\s*([가-힣]{2,4})/i);
  return fromText ? fromText[1] : null;
}

/**
 * @param {string} text 이력서 원문
 * @param {{ name?: string | null, alias: string, extra?: string[] }} opts
 *   name 지원자 이름(있으면 alias 로 바꾼다) · alias 지원자 번호 · extra HR 담당자가 직접 짚은 개인정보 문자열
 * @returns {{
 *   maskedText: string,                        AI 에 넣을 본문
 *   rawTagged: string,                         원문에서 개인정보 자리만 ⟦PII:n⟧ 으로 바꾼 본문
 *   pii: Array<{ n: number, kind: string, value: string }>,   표식 번호 → 원래 값 (암호화해서 저장한다)
 *   report: Record<string, number>             가린 항목별 개수
 * }}
 */
export function mask(text, { name = null, alias, extra = [] }) {
  const spans = findSpans(text, extra);
  const pii = [];
  const report = { phone: 0, email: 0, rrn: 0, address: 0, manual: 0, salary: 0, name: 0 };
  let masked = '';
  let rawTagged = '';
  let at = 0;
  spans.forEach((s, i) => {
    const before = text.slice(at, s.start);
    masked += before + MARK[s.kind];
    rawTagged += before + tag(i + 1);
    pii.push({ n: i + 1, kind: s.kind, value: text.slice(s.start, s.end) });
    report[s.kind] += 1;
    at = s.end;
  });
  masked += text.slice(at);
  rawTagged += text.slice(at);

  masked = masked.replace(SALARY_LINE, () => {
    report.salary += 1;
    return '처우 협의 중';
  });
  if (name && name.length >= 2) {
    const parts = masked.split(name);
    report.name = parts.length - 1;
    masked = parts.join(alias);
  }
  return { maskedText: masked, rawTagged, pii, report };
}

/** rawTagged 와 pii 로 원문을 되살린다 */
export const restore = (rawTagged, pii) =>
  rawTagged.replace(/⟦PII:(\d+)⟧/g, (m, n) => pii.find((p) => p.n === Number(n))?.value ?? m);
