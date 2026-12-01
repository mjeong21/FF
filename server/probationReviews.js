// 수습평가 화면(src/features/probation)의 진행 기록 저장과 AI 호출.
// - 기록: 화면이 만든 평가 기록(review) 한 건을 통째로 jsonb 로 둔다 (테이블 probation_reviews, SQL 8절).
//   다른 화면 테이블과 따로 묶어, 이 테이블이 아직 없어도 나머지 저장은 Supabase 에 남는다 (없으면 메모리).
// - AI: 화면이 보낸 지시문 · 입력 · 출력 형식(JSON Schema)을 OpenAI 에 그대로 넘기고 글만 돌려준다.
//   키(OPENAI_API_KEY)는 서버에만 있고 브라우저로 나가지 않는다. 결과 검증은 화면(llm.js)이 한다.
import OpenAI from 'openai';
import { createStore } from './db.js';

export const REVIEWS = 'probation_reviews';
const MAX_REVIEW_BYTES = 900_000;
const MAX_SYSTEM = 4_000;
const MAX_INPUT = 60_000;

export class ProbationError extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export function createProbationReviews(env = process.env, { client } = {}) {
  const db = createStore(env, { name: 'probation-reviews', tables: [REVIEWS] });
  const model = env.OPENAI_MODEL || 'gpt-6.2-astra';
  const effort = env.PROBATION_REASONING_EFFORT || 'low';
  let openai = client ?? null;

  async function list() {
    const [info, rows] = await Promise.all([db.info(), db.all(REVIEWS)]);
    return {
      store: info.store,
      storeReason: info.reason ?? null,
      items: rows
        .filter((r) => r.data && typeof r.data === 'object')
        .map((r) => ({ ...r.data, id: r.id })),
    };
  }

  async function save(id, review, ctx = {}) {
    if (!review || typeof review !== 'object' || Array.isArray(review))
      throw new ProbationError(400, 'invalid_input', '평가 기록이 올바르지 않습니다');
    if (!id || (review.id != null && String(review.id) !== id))
      throw new ProbationError(400, 'invalid_input', '평가 기록의 id 가 주소와 다릅니다');
    const data = { ...review, id };
    if (Buffer.byteLength(JSON.stringify(data)) > MAX_REVIEW_BYTES)
      throw new ProbationError(413, 'too_large', '평가 기록이 너무 큽니다');
    const updatedAt = new Date().toISOString();
    await db.put(REVIEWS, [{ id, data, updated_role: ctx.role ?? null, updated_at: updatedAt }]);
    const info = await db.info();
    return { id, updatedAt, store: info.store, storeReason: info.reason ?? null };
  }

  const aiInfo = () => ({ provider: 'OpenAI', model, available: !!(client || env.OPENAI_API_KEY) });

  /** 화면의 llm.js 가 부른다: { system, input, schema } → { text, model } */
  async function generate({ system, input, schema } = {}) {
    if (typeof system !== 'string' || !system.trim() || typeof input !== 'string' || !input.trim())
      throw new ProbationError(400, 'invalid_input', '지시문과 입력이 필요합니다');
    if (system.length > MAX_SYSTEM || input.length > MAX_INPUT)
      throw new ProbationError(413, 'too_large', 'AI 에 보낼 자료가 너무 깁니다');
    if (!aiInfo().available)
      throw new ProbationError(
        503,
        'ai_unavailable',
        'OPENAI_API_KEY 가 없어 AI 를 실행할 수 없습니다. .env.local 에 넣고 서버를 다시 띄우세요.',
      );
    openai ??= new OpenAI({ apiKey: env.OPENAI_API_KEY });
    const format =
      schema && typeof schema === 'object'
        ? { type: 'json_schema', name: 'result', schema, strict: false }
        : { type: 'text' };
    let response;
    try {
      response = await openai.responses.create(
        {
          model,
          instructions: system,
          input,
          text: { format },
          reasoning: { effort },
          // 평가 자료가 OpenAI 서버에 응답 객체로 남지 않게 한다
          store: false,
        },
        { timeout: 120_000 },
      );
    } catch (e) {
      const status = e?.status;
      if (status === 401)
        throw new ProbationError(
          502,
          'ai_failed',
          'OpenAI 인증에 실패했습니다. OPENAI_API_KEY 를 확인하세요.',
        );
      if (status === 429)
        throw new ProbationError(502, 'ai_failed', 'OpenAI 요청 한도(또는 잔액)를 넘었습니다.');
      throw new ProbationError(
        502,
        'ai_failed',
        `OpenAI 가 요청을 처리하지 못했습니다 (${status ?? '연결'}): ${String(e?.message ?? e).slice(0, 200)}`,
      );
    }
    if (response.status === 'incomplete')
      throw new ProbationError(502, 'ai_failed', 'AI 응답이 중간에 끊겼습니다. 다시 시도하세요.');
    const text = String(response.output_text ?? '').trim();
    if (!text) throw new ProbationError(502, 'ai_failed', 'AI 응답 내용이 비어 있습니다.');
    return { text, model };
  }

  return { list, save, generate, aiInfo };
}
