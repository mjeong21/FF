// 온보딩 규정 지식베이스: 색인된 문단을 읽어 BM25(한글 2글자 단위) + BGE-M3 벡터를 RRF 로 합쳐 찾는다.
// 문단은 Supabase onboarding_kb_chunks 에서 읽고, 실패하면 tmp/onboarding-index.json (npm run index:onboarding 의 사본)을 쓴다.
// 임베딩 서버가 없거나 2.5초 안에 답하지 않으면 BM25 만 쓴다.
import { existsSync, readFileSync } from 'node:fs';
import { selectAll, supabaseConfig, upsert } from './supabase.js';

const LOCAL_INDEX = new URL('../tmp/onboarding-index.json', import.meta.url);
const TTL = 60_000;
const RRF_K = 60;
const K1 = 1.2;
const B = 0.75;

/** 조사·어미 영향을 줄이려고 공백·문장부호를 뺀 글자를 2글자씩 자른다 */
export function bigrams(text) {
  const out = [];
  for (const w of text.toLowerCase().split(/[^0-9a-z가-힣]+/)) {
    if (w.length === 1) out.push(w);
    for (let i = 0; i + 2 <= w.length; i++) out.push(w.slice(i, i + 2));
  }
  return out;
}

// 질문에서 주제어만 남길 때 버리는 말 (의문사 · 서술어)
const STOP =
  /^(어떻게|어떤|어느|어디|어디서|언제|누구|무엇|무슨|뭐|몇|얼마|얼마나|왜|그럼|그러면|그리고|그런데|혹시|좀|제가|저는|저|우리|회사|관련|대해|대해서|경우|알려|알려줘|알려주세요|궁금|궁금해요|궁금합니다|하나|되나|있나|없나|하면|되면|하는|되는|있는|없는|해야|써야|수|것|때|건|거|게|날)$/;
const ENDING =
  /(하나요|되나요|인가요|있나요|없나요|할까요|될까요|하면요|합니까|입니까|인지요|이에요|예요|해요|나요|까요|면요|요)$/;
const PARTICLE =
  /(에서는|에서도|으로는|에서|에게|한테|으로|부터|까지|이나|이란|은|는|이|가|을|를|에|의|도|만|과|와|로|할|일)$/;

/** 질문의 주제어 (어미 · 조사 · 의문사를 뺀 낱말) */
export function keywords(text) {
  const out = [];
  for (const raw of text.split(/[^0-9a-zA-Z가-힣]+/)) {
    if (!raw || STOP.test(raw)) continue;
    let w = raw.replace(ENDING, '');
    if (w.length > 2) w = w.replace(PARTICLE, '');
    if (w.length >= 2 && !STOP.test(w)) out.push(w.toLowerCase());
  }
  return [...new Set(out)];
}

/** 주제어 가운데 글에 실제로 나오는 비율 (0~1). 주제어가 없으면 null */
export function coverage(kws, plain) {
  if (!kws.length) return null;
  return kws.filter((k) => plain.includes(k)).length / kws.length;
}

export const toPlain = (text) => text.toLowerCase().replace(/[^0-9a-z가-힣]+/g, '');

function build(chunks) {
  const docs = chunks.map((c) => {
    const terms = bigrams(c.content);
    const tf = new Map();
    for (const t of terms) tf.set(t, (tf.get(t) ?? 0) + 1);
    return { chunk: c, tf, len: terms.length, plain: toPlain(c.content) };
  });
  const df = new Map();
  for (const d of docs) for (const t of d.tf.keys()) df.set(t, (df.get(t) ?? 0) + 1);
  const avg = docs.reduce((s, d) => s + d.len, 0) / (docs.length || 1);
  return { docs, df, avg, n: docs.length, vectors: docs.filter((d) => d.chunk.embedding).length };
}

/** 문단 저장소. load() 는 60초 동안 같은 색인을 돌려준다 */
export function createKb(env = process.env) {
  const cfg = supabaseConfig(env);
  const table = env.ONBOARDING_KB_TABLE ?? 'onboarding_kb_chunks';
  const embedUrl = (env.ONBOARDING_EMBED_URL ?? 'http://127.0.0.1:19050').replace(/\/$/, '');
  let cache = null;
  const extras = []; // Supabase 를 못 쓸 때 HR 이 등록한 답을 메모리에 둔다

  async function load() {
    if (cache && Date.now() - cache.at < TTL) return cache.index;
    let chunks = null;
    let store = 'none';
    let error = null;
    if (cfg.ready) {
      try {
        const rows = await selectAll(
          cfg,
          table,
          'select=id,file,doc_title,section,content,last_modified,notes,embedding&order=id.asc',
          { timeout: 6000 },
        );
        chunks = rows.map((r) => ({
          ...r,
          embedding: typeof r.embedding === 'string' ? JSON.parse(r.embedding) : r.embedding,
        }));
        store = 'supabase';
      } catch (e) {
        error = e.message;
        console.warn(`[onboarding] 규정 색인을 Supabase 에서 읽지 못했습니다: ${e.message}`);
      }
    }
    if (!chunks?.length && existsSync(LOCAL_INDEX)) {
      chunks = JSON.parse(readFileSync(LOCAL_INDEX, 'utf8')).chunks;
      store = 'file';
    }
    if (store !== 'supabase') {
      chunks = [...(chunks ?? []).filter((c) => !extras.some((x) => x.id === c.id)), ...extras];
    }
    const index = { ...build(chunks ?? []), store, error };
    // 읽지 못했을 때는 캐시하지 않아 다음 질문에서 바로 다시 시도한다
    if (index.n) cache = { at: Date.now(), index };
    return index;
  }

  /** 질문 임베딩 (길이 1 정규화). 2.5초 안에 못 받으면 null → BM25 만 쓴다 */
  async function embedQuery(text) {
    try {
      const r = await fetch(`${embedUrl}/v1/embeddings`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ model: 'bge-m3', input: [text] }),
        signal: AbortSignal.timeout(2500),
      });
      if (!r.ok) return null;
      const v = (await r.json()).data[0].embedding;
      const norm = Math.hypot(...v) || 1;
      return v.map((x) => x / norm);
    } catch {
      return null;
    }
  }

  /**
   * @returns {Promise<{hits: Array<{chunk, bm25: number, sim: number|null, rrf: number, coverage: number}>, mode: 'hybrid'|'bm25', store: string}>}
   *   coverage = 질문 주제어 가운데 그 문단에 실제로 나오는 비율 (0~1). 주제어가 없으면 null
   */
  async function search(query, { limit = 4 } = {}) {
    const index = await load();
    if (!index.n) return { hits: [], mode: 'bm25', store: index.store, error: index.error };

    const q = [...new Set(bigrams(query))];
    const byBm25 = index.docs
      .map((d) => {
        let score = 0;
        for (const t of q) {
          const f = d.tf.get(t);
          if (!f) continue;
          const idf = Math.log(1 + (index.n - index.df.get(t) + 0.5) / (index.df.get(t) + 0.5));
          score += (idf * f * (K1 + 1)) / (f + K1 * (1 - B + (B * d.len) / index.avg));
        }
        return { d, bm25: score };
      })
      .sort((a, b) => b.bm25 - a.bm25);

    const fused = new Map();
    byBm25.forEach((s, i) => {
      fused.set(s.d.chunk.id, { ...s, sim: null, rrf: s.bm25 > 0 ? 1 / (RRF_K + i + 1) : 0 });
    });

    const vector = index.vectors ? await embedQuery(query) : null;
    if (vector) {
      index.docs
        .filter((d) => d.chunk.embedding)
        .map((d) => ({ d, sim: d.chunk.embedding.reduce((s, v, i) => s + v * vector[i], 0) }))
        .sort((a, b) => b.sim - a.sim)
        .forEach((s, i) => {
          const e = fused.get(s.d.chunk.id);
          e.sim = s.sim;
          e.rrf += 1 / (RRF_K + i + 1);
        });
    }

    const kws = keywords(query);
    const hits = [...fused.values()]
      .sort((a, b) => b.rrf - a.rrf || b.bm25 - a.bm25)
      .slice(0, limit)
      .map(({ d, bm25, sim, rrf }) => ({
        chunk: d.chunk,
        bm25,
        sim,
        rrf,
        plain: d.plain,
        coverage: coverage(kws, d.plain),
      }));
    return { hits, mode: vector ? 'hybrid' : 'bm25', store: index.store, keywords: kws };
  }

  /** 문단 id 로 바로 꺼낸다 (앞 답변의 근거를 이어 쓸 때) */
  async function byIds(ids) {
    const index = await load();
    return ids
      .map((id) => index.docs.find((d) => d.chunk.id === id))
      .filter(Boolean)
      .map((d) => ({ chunk: d.chunk, plain: d.plain, bm25: 0, sim: null, rrf: 0, coverage: null }));
  }

  /** HR 이 등록한 답을 문단으로 넣는다 (Supabase 가 기준, 못 쓰면 메모리). 다음 질문부터 바로 검색된다 */
  async function addChunk(chunk) {
    const embedding = await embedQuery(chunk.content);
    const row = {
      ...chunk,
      embedding,
      embed_model: embedding ? 'bge-m3' : null,
      indexed_at: embedding ? new Date().toISOString() : null,
    };
    let saved = false;
    if (cfg.ready) {
      try {
        await upsert(cfg, table, [
          { ...row, embedding: embedding ? JSON.stringify(embedding) : null },
        ]);
        saved = true;
      } catch (e) {
        console.warn(
          `[onboarding] HR 답변을 규정 색인에 올리지 못했습니다 (메모리에만 반영): ${e.message}`,
        );
      }
    }
    if (!saved) {
      const i = extras.findIndex((x) => x.id === row.id);
      if (i >= 0) extras[i] = row;
      else extras.push(row);
    }
    cache = null;
    return { indexed: Boolean(embedding), store: saved ? 'supabase' : 'memory' };
  }

  return { load, search, byIds, addChunk };
}
