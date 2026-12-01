// 1on1 면담 기록을 읽어 오는 곳. 설계: docs/jobs-design.md 6절
// 실제 노션에는 접근할 수 없다 (고객은 노션 API 키를 쓰지 않고 Claude 에서 MCP 로 읽는다 — 데이터팩 00_공통/06 1절).
// 그래서 읽는 부분을 인터페이스로 떼어 두고, 지금은 데이터팩의 가공 기록을 읽는 fixture 구현만 둔다.
//   { name, available(), listRecords() → [{ id, memberNo, org, team, round, date, body, offRecord }] }
// 데이터팩은 저장소 밖(../02…)에만 있다. 폴더가 없으면 available() 이 false 이고 빈 목록을 돌려준다.
//   ONEONONE_DATAPACK_DIR (기본 ../02.인터뷰후요청자료-FF_HR과제_데이터팩_20261125/04_1on1/05_면담기록)
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const DEFAULT_DIR = '../02.인터뷰후요청자료-FF_HR과제_데이터팩_20261125/04_1on1/05_면담기록';

/** 머리말 표의 「| 항목 | 값 |」 */
const field = (text, name) =>
  text.match(new RegExp(`^\\|\\s*${name}\\s*\\|\\s*([^|\\n]+?)\\s*\\|`, 'm'))?.[1] ?? null;

export function parseRecord(text) {
  const memberNo = field(text, '구성원 번호');
  const date = field(text, '면담일')?.slice(0, 10) ?? null;
  if (!memberNo || !/^\d{4}-\d{2}-\d{2}$/.test(date ?? '')) return null;
  const org = field(text, '소속') ?? '';
  const round = field(text, '면담 차수') ?? '';
  const from = text.search(/^## /m);
  const body = (from >= 0 ? text.slice(from) : text)
    .split('\n')
    // 오프더레코드로 요청한 구간은 원본에도 내용이 없다. 표시 줄도 넘기지 않는다
    .filter((line) => !/오프더레코드/.test(line))
    .join('\n')
    .trim();
  return {
    id: `DP-${memberNo.replace(/\D/g, '')}-${round.replace(/\D/g, '') || '1'}`,
    memberNo,
    org,
    team: org.split('/').at(-1).trim(),
    round,
    date,
    body,
    offRecord: /^있음/.test(field(text, '오프더레코드 구간') ?? ''),
  };
}

export function createOneOnOneSource(env = process.env) {
  const dir = resolve(process.cwd(), env.ONEONONE_DATAPACK_DIR ?? DEFAULT_DIR);
  const available = () => existsSync(dir);
  const listRecords = () =>
    available()
      ? readdirSync(dir)
          .filter((f) => f.endsWith('.md'))
          .sort()
          .map((f) => parseRecord(readFileSync(join(dir, f), 'utf8')))
          .filter(Boolean)
      : [];
  return {
    name: 'datapack:04_1on1/05_면담기록',
    available,
    listRecords,
    getRecord: (id) => listRecords().find((r) => r.id === id) ?? null,
  };
}
