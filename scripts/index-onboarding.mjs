// 온보딩 규정 색인: 데이터팩 규정(md) → 절 단위 문단 → BGE-M3 임베딩(:19050) → Supabase onboarding_kb_chunks
//   npm run index:onboarding              바뀐 문단만 임베딩해 올린다
//   npm run index:onboarding -- --full    전부 다시 임베딩
//   npm run index:onboarding -- --dry     문단만 만들어 목록 출력 (임베딩 · 저장 안 함)
// 결과는 tmp/onboarding-index.json 에도 남긴다 (git 제외). Supabase 설정이 없으면 파일만 만든다.
// 임베딩 서버가 없으면 임베딩 없이 저장한다 — 그 문단은 벡터 검색에 쓰이지 않는다.
// 대상은 개인정보가 없는 규정 8개 파일뿐이다 (00_공통/05_AI_사용_보안_가이드.md 2부 2절).
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { remove, selectAll, supabaseConfig, upsert } from '../server/supabase.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATAPACK = path.resolve(
  ROOT,
  process.env.ONBOARDING_DATAPACK_DIR ??
    '../02.인터뷰후요청자료-FF_HR과제_데이터팩_20261125/02_온보딩',
);
const REG_DIR = '10_사내규정_감명본';
const FILES = [
  '01_근태규정.md',
  '02_휴가규정.md',
  '03_맞춤휴가_휴직_단축근로.md',
  '04_급여.md',
  '05_복리후생.md',
  '06_사무실출근과_업무루틴.md',
  '07_신규입사자_보안교육.md',
  '08_개정이력.md',
];
const EMBED_URL = (process.env.ONBOARDING_EMBED_URL ?? 'http://127.0.0.1:19050').replace(/\/$/, '');
const EMBED_MODEL = 'bge-m3';
const EMBED_DIM = 1024;
const TABLE = process.env.ONBOARDING_KB_TABLE ?? 'onboarding_kb_chunks';
const OUT = path.join(ROOT, 'tmp/onboarding-index.json');
const args = new Set(process.argv.slice(2));

// 08_개정이력.md 4절(시행 예정) · 6절(알려진 어긋남)에서 옮긴 표시. 챗봇은 이 표시가 붙은 문단을 단정해서 답하지 않는다.
const NOTES = [
  {
    file: '05_복리후생.md',
    section: /^1\./,
    conflict:
      '자기개발비: 이 페이지는 「연 1회 신청」, 2025년 공지는 상반기 · 하반기 나눠 지급. 공지가 맞다 (08_개정이력.md 6절)',
  },
  {
    file: '07_신규입사자_보안교육.md',
    section: /^(2|5)\./,
    conflict:
      '화면 잠금 5분(2절) ↔ 화면보호기 10분(5절), 비밀번호 조합 기준도 다르다. 정해지지 않음 — 경영관리팀 확인 필요 (08_개정이력.md 6절)',
  },
  {
    file: '01_근태규정.md',
    section: /휴게시간/,
    pending_change:
      '2026-12-01 휴게시간 폐지 예정. 시행일까지는 본문 규칙이 유효하다 (08_개정이력.md 4절)',
  },
  {
    file: '02_휴가규정.md',
    section: /› 반반차/,
    pending_change:
      '2026-12-01부터 반반차는 출근을 2시간 늦추거나 퇴근을 2시간 당기는 방식만 허용 (08_개정이력.md 4절)',
  },
];

const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 32);

/** 파일 하나를 절(##) · 소절(###) 단위 문단으로 나눈다 */
function chunkFile(name) {
  const file = `${REG_DIR}/${name}`;
  const lines = readFileSync(path.join(DATAPACK, file), 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  const docTitle =
    lines
      .find((l) => l.startsWith('# '))
      ?.slice(2)
      .trim() ?? name;
  const lastModified =
    lines.join('\n').match(/\|\s*최종 수정\s*\|\s*(\d{4}-\d{2}-\d{2})/)?.[1] ?? null;

  const chunks = [];
  let h2 = null;
  let h3 = null;
  let n2 = 0;
  let n3 = 0;
  let body = [];
  const flush = () => {
    const text = body.join('\n').trim();
    body = [];
    if (!h2 || !text) return;
    const section = h3 ? `${h2} › ${h3}` : h2;
    const content = `${docTitle} › ${section}\n\n${text}`;
    const note = {};
    for (const r of NOTES) {
      if (r.file !== name || !r.section.test(section)) continue;
      if (r.conflict) note.conflict = r.conflict;
      if (r.pending_change) note.pending_change = r.pending_change;
    }
    chunks.push({
      id: `${file}#${n2}${h3 ? `.${n3}` : ''}`,
      file,
      doc_title: docTitle,
      section,
      content,
      content_hash: sha(content),
      last_modified: lastModified,
      notes: Object.keys(note).length ? note : null,
    });
  };
  for (const line of lines) {
    if (line.startsWith('## ')) {
      flush();
      h2 = line.slice(3).trim();
      h3 = null;
      n2 += 1;
      n3 = 0;
    } else if (line.startsWith('### ')) {
      flush();
      h3 = line.slice(4).trim();
      n3 += 1;
    } else if (h2) body.push(line);
  }
  flush();
  return chunks;
}

/** BGE-M3 서버로 임베딩. 길이 1로 정규화해 내적 = 코사인이 되게 한다 */
async function embed(inputs) {
  const r = await fetch(`${EMBED_URL}/v1/embeddings`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ model: EMBED_MODEL, input: inputs }),
    signal: AbortSignal.timeout(120000),
  });
  if (!r.ok) throw new Error(`임베딩 서버 ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const { data } = await r.json();
  return data
    .sort((a, b) => a.index - b.index)
    .map(({ embedding }) => {
      if (embedding.length !== EMBED_DIM)
        throw new Error(`임베딩 차원 ${embedding.length} (기대 ${EMBED_DIM})`);
      const norm = Math.hypot(...embedding) || 1;
      return embedding.map((v) => Number((v / norm).toFixed(6)));
    });
}

// ── 1. 문단 만들기 ──
if (!existsSync(path.join(DATAPACK, REG_DIR))) {
  console.error(
    `데이터팩을 찾지 못했습니다: ${path.join(DATAPACK, REG_DIR)}\nONBOARDING_DATAPACK_DIR 로 02_온보딩 폴더를 지정하세요.`,
  );
  process.exit(1);
}
const chunks = FILES.flatMap(chunkFile);
console.log(
  `문단 ${chunks.length}개 (파일 ${FILES.length}개, ${chunks.reduce((s, c) => s + c.content.length, 0).toLocaleString()}자)`,
);

if (args.has('--dry')) {
  console.table(
    chunks.map((c) => ({
      id: c.id,
      section: c.section,
      글자: c.content.length,
      수정일: c.last_modified,
      표시: c.notes ? Object.keys(c.notes).join(',') : '',
    })),
  );
  process.exit(0);
}

// ── 2. 이미 색인된 것 확인 (Supabase 가 기준, 없으면 로컬 파일) ──
const cfg = supabaseConfig();
const prev = new Map();
if (!args.has('--full')) {
  if (existsSync(OUT))
    for (const c of JSON.parse(readFileSync(OUT, 'utf8')).chunks) prev.set(c.id, c);
  if (cfg.ready) {
    const rows = await selectAll(
      cfg,
      TABLE,
      'select=id,content_hash,embedding,embed_model,indexed_at',
    );
    prev.clear();
    for (const r of rows)
      prev.set(r.id, {
        ...r,
        embedding: typeof r.embedding === 'string' ? JSON.parse(r.embedding) : r.embedding,
      });
  }
}
const stale = chunks.filter((c) => {
  const p = prev.get(c.id);
  return !(p && p.content_hash === c.content_hash && p.embedding && p.embed_model === EMBED_MODEL);
});

// ── 3. 바뀐 문단만 임베딩 ──
const vectors = new Map();
let embedError = null;
if (stale.length) {
  try {
    for (let i = 0; i < stale.length; i += 16) {
      const part = stale.slice(i, i + 16);
      (await embed(part.map((c) => c.content))).forEach((v, k) => vectors.set(part[k].id, v));
    }
  } catch (e) {
    if (args.has('--full')) {
      // --full 은 기존 임베딩을 쓰지 않으므로 그대로 저장하면 색인이 전부 비워진다. 저장하지 않고 멈춘다
      console.error(`임베딩 실패 — 저장하지 않았습니다 (${EMBED_URL}): ${e.message}`);
      process.exit(1);
    }
    embedError = e.message;
    vectors.clear();
    console.warn(`임베딩 실패 — 임베딩 없이 저장합니다 (${EMBED_URL}): ${e.message}`);
  }
}
const now = new Date().toISOString();
const rows = chunks.map((c) => {
  const p = prev.get(c.id);
  const fresh = vectors.get(c.id);
  const kept = !stale.includes(c) ? p : null;
  return {
    ...c,
    embedding: fresh ?? kept?.embedding ?? null,
    embed_model: fresh || kept ? EMBED_MODEL : null,
    indexed_at: fresh ? now : (kept?.indexed_at ?? null),
  };
});

// ── 4. 저장 ──
mkdirSync(path.dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ model: EMBED_MODEL, dim: EMBED_DIM, at: now, chunks: rows }));
const indexed = rows.filter((r) => r.embedding).length;
console.log(
  `임베딩: 새로 ${vectors.size} · 그대로 ${chunks.length - stale.length} · 없음 ${rows.length - indexed}${embedError ? ' (임베딩 서버 확인 필요)' : ''}`,
);
console.log(`파일: ${path.relative(ROOT, OUT)}`);

if (!cfg.ready) {
  console.log('Supabase: SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 가 없어 올리지 않았습니다.');
} else {
  // pgvector 열은 PostgREST 에서 "[…]" 문자열로 받는다
  await upsert(
    cfg,
    TABLE,
    rows.map((r) => ({ ...r, embedding: r.embedding ? JSON.stringify(r.embedding) : null })),
    { batch: 20 },
  );
  const ids = rows.map((r) => `"${r.id}"`).join(',');
  // 규정 문단만 정리한다 — HR 이 화면에서 등록한 답(file = 'HR 등록 답변')은 건드리지 않는다
  await remove(
    cfg,
    TABLE,
    `file=like.${encodeURIComponent(`${REG_DIR}/*`)}&id=not.in.(${encodeURIComponent(ids)})`,
  );
  console.log(`Supabase: ${TABLE} 에 ${rows.length}개 반영 (목록에서 빠진 문단은 삭제)`);
}
