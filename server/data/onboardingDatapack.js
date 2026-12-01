// 데이터팩(../02…/02_온보딩)의 온보딩 체크리스트 56항목과 채다온의 진행 기록을 테이블 행으로 바꾼다. 설계: docs/jobs-design.md 8절
// 데이터팩은 저장소 밖에만 있다. 폴더가 없으면 null 을 돌려주고, 부르는 쪽은 예시 데이터를 그대로 쓴다.
//   02_온보딩_체크리스트_양식.csv         항목 · 단계 · 기준일 · 담당
//   03_온보딩_체크리스트_예시_채다온.csv/md  채다온(E-15)의 기한 · 상태 · 처리한 사람
// 진행 기록이 있는 입사자는 채다온 한 명이다. 나머지 예시 입사자는 완료 비율만 56항목에 맞춰 옮긴다(지어낸 값).
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const DEFAULT_DATAPACK_DIR = '../02.인터뷰후요청자료-FF_HR과제_데이터팩_20261125/02_온보딩';
const ITEMS_CSV = '02_온보딩_체크리스트_양식.csv';
const HIRE_CSV = '03_온보딩_체크리스트_예시_채다온.csv';
const HIRE_MD = '03_온보딩_체크리스트_예시_채다온.md';
const DONE = ['완료', '늦게 완료', '다시 확인 후 완료'];

/** 따옴표 · 줄바꿈이 든 칸도 읽는 CSV 파서 */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cur = '';
  let quoted = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i += 1) {
    const c = t[i];
    if (quoted) {
      if (c === '"' && t[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (c === '"') quoted = false;
      else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') {
      row.push(cur);
      cur = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && t[i + 1] === '\n') i += 1;
      row.push(cur);
      rows.push(row);
      row = [];
      cur = '';
    } else cur += c;
  }
  if (cur || row.length) rows.push([...row, cur]);
  const [head, ...body] = rows.filter((r) => r.some((x) => x !== ''));
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h.trim(), (r[i] ?? '').trim()])));
}

const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v ?? '');
const mdField = (text, name) =>
  text.match(new RegExp(`^\\|\\s*${name}\\s*\\|\\s*([^|\\n]+?)\\s*\\|`, 'm'))?.[1] ?? '';

/**
 * @param {string} [dir] 데이터팩의 02_온보딩 폴더
 * @param {{ hires?: object[], doneCount?: Record<string, number>, oldTotal?: number }} [keep]
 *   이미 있는 예시 입사자와 그들의 완료 수 — 완료 비율을 56항목에 맞춰 옮긴다
 * @returns {{ items, hires, progress, hireId, unresolved } | null} 폴더나 파일이 없으면 null
 */
export function buildDatapackSeed(dir = DEFAULT_DATAPACK_DIR, keep = {}, now = new Date()) {
  const base = resolve(process.cwd(), dir);
  const file = (name) => join(base, name);
  if (![ITEMS_CSV, HIRE_CSV, HIRE_MD].every((f) => existsSync(file(f)))) return null;

  const items = parseCsv(readFileSync(file(ITEMS_CSV), 'utf8')).map((r, i) => ({
    id: r['항목ID'],
    label: r['항목'],
    sort_order: i + 1,
    phase: r['단계'] || null,
    due_rule: r['기준일'] || null,
    owner: r['담당'] || null,
    co_owner: r['함께'] || null,
    condition: r['조건'] || null,
    done_criteria: r['완료 기준'] || null,
    guide_doc: r['안내 문서'] || null,
  }));

  const md = readFileSync(file(HIRE_MD), 'utf8');
  const who = mdField(md, '입사자').match(/^(\S+)\s*\(([^)]+)\)/);
  const hireId = who?.[2] ?? 'E-15';
  const hire = {
    id: hireId,
    name: who?.[1] ?? '채다온',
    // 화면은 '팀 · 직무' 로 나눠 쓴다
    team: `${mdField(md, '소속').split(' ').at(-1)} · ${mdField(md, '직무').split('·')[0].trim()}`,
    start_date: mdField(md, '입사일').slice(0, 10),
    reminded_at: null,
    sort_order: 0,
    confirmed_at: mdField(md, '합격 확정').slice(0, 10) || null,
  };

  const ids = new Set(items.map((it) => it.id));
  const stamp = now.toISOString();
  const progress = parseCsv(readFileSync(file(HIRE_CSV), 'utf8'))
    .filter((r) => ids.has(r['항목ID']))
    .map((r) => ({
      id: `${hireId}:${r['항목ID']}`,
      hire_id: hireId,
      item_id: r['항목ID'],
      done: DONE.includes(r['상태']),
      updated_at: isDate(r['완료일']) ? `${r['완료일']}T09:00:00+09:00` : stamp,
      due_date: isDate(r['기한']) ? r['기한'] : null,
      done_by: r['처리한 사람'] || null,
      rechecked_at: isDate(r['다시 확인한 날']) ? r['다시 확인한 날'] : null,
    }));

  // 예시 입사자: 진행 기록이 없으므로 완료 비율만 옮긴다 (앞 항목부터 완료한 것으로)
  const others = (keep.hires ?? [])
    .filter((h) => h.id !== hireId)
    .map((h) => ({ ...h, confirmed_at: h.confirmed_at ?? null }));
  for (const h of others) {
    const n = Math.round(((keep.doneCount?.[h.id] ?? 0) / (keep.oldTotal || 1)) * items.length);
    for (const [i, it] of items.entries())
      progress.push({
        id: `${h.id}:${it.id}`,
        hire_id: h.id,
        item_id: it.id,
        done: i < n,
        updated_at: stamp,
        due_date: null,
        done_by: null,
        rechecked_at: null,
      });
  }

  return {
    items,
    hires: [hire, ...others],
    progress,
    hireId,
    /** 날짜 하나로 정해지지 않아 기한을 계산하지 못하는 기준일 (채다온은 CSV 의 기한을 그대로 쓴다) */
    unresolved: items
      .filter((it) => !/^D\s*[+-]\s*\d+$|^확정\s*\+\s*\d+일$/.test(it.due_rule ?? ''))
      .map((it) => ({ id: it.id, dueRule: it.due_rule })),
  };
}
