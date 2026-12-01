import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 분석 결과 · 보고서 · 개선 과제 저장소 (JSON 파일)
 * 실제 운영 시 DB 로 교체한다. 파일은 server/.data/ 에 두고 git 에 올리지 않는다.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const DIR = process.env.OFFBOARDING_DATA_DIR ?? path.join(here, '..', '.data');
const FILE = path.join(DIR, 'offboarding-store.json');

const EMPTY = {
  /** 마지막으로 성공한 분석 실행 기준 결과 */
  analyses: {}, // recordId → analysis
  report: null, // { id, generatedAt, runId, aiDraft, hr, status, deliveredAt }
  tasks: [],
  lastRun: null, // { id, status, startedAt, finishedAt, error }
};

let state = null;
let writing = Promise.resolve();

export async function load() {
  if (state) return state;
  try {
    state = { ...structuredClone(EMPTY), ...JSON.parse(await readFile(FILE, 'utf8')) };
  } catch {
    state = structuredClone(EMPTY);
  }
  return state;
}

/** 변경 함수를 적용하고 파일에 순서대로 저장 */
export async function update(mutator) {
  const s = await load();
  mutator(s);
  writing = writing.then(async () => {
    await mkdir(DIR, { recursive: true });
    await writeFile(FILE, JSON.stringify(s, null, 2), 'utf8');
  });
  await writing;
  return s;
}

export const newId = (prefix) =>
  `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
