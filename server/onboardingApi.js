// 온보딩 서버 측 API — Vite 개발/프리뷰 서버의 미들웨어로 동작한다 (vite.config.js 에서 등록).
// 키를 브라우저에 내보내지 않으려고 Supabase 호출을 여기서 한다. 로컬(127.0.0.1) 실행 전용이다.
//   GET  /api/onboarding/suggestions → { items: [{ id, question, category }], store: 'supabase' | 'seed', error? }
//   GET  /api/onboarding                       화면 전체 상태 (입사자 · 체크리스트 · 미답변 질문 · 진행률 · 자주 묻는 질문)
//   POST /api/onboarding/ask { message, history, stream? }   답변 (+ 넘긴 질문). 질문은 기록된다. stream: true 면 SSE 로 글자 단위 전송
//   POST /api/onboarding/checklist { itemId, done }          체크리스트 체크
//   POST /api/onboarding/questions/<id>/answer { answer, source, scope }   HR 공식 답변 등록
//   POST /api/onboarding/remind                              미완료자 리마인드 기록
import { readFileSync } from 'node:fs';
import { createOnboardingService } from './onboardingService.js';
import { selectAll, supabaseConfig } from './supabase.js';

const SEED = JSON.parse(
  readFileSync(new URL('./data/onboardingSuggestions.json', import.meta.url), 'utf8'),
);
const TTL = 60_000;

const pick = (rows) =>
  [...rows]
    .sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
    .map(({ id, question, category }) => ({ id, question, category: category ?? null }));

/** Supabase 에서 제시질문을 읽는다. 설정이 없거나 실패하면 내장 목록(seed)으로 계속 동작한다 */
export function createSuggestionLoader(env = process.env) {
  const cfg = supabaseConfig(env);
  const table = env.ONBOARDING_SUGGESTIONS_TABLE ?? 'onboarding_suggestions';
  let cache = null;

  return async function load() {
    if (cache && Date.now() - cache.at < TTL) return cache.value;
    let value;
    if (!cfg.ready) {
      value = {
        items: pick(SEED),
        store: 'seed',
        error: 'SUPABASE_URL · SUPABASE_SERVICE_ROLE_KEY 가 없습니다',
      };
    } else {
      try {
        const rows = await selectAll(
          cfg,
          table,
          'select=id,question,category,sort_order&active=is.true&order=sort_order.asc',
          { timeout: 4000 },
        );
        value = { items: pick(rows), store: 'supabase' };
      } catch (e) {
        console.warn(
          `[onboarding] 제시질문을 Supabase 에서 읽지 못해 내장 목록을 씁니다: ${e.message}`,
        );
        value = { items: pick(SEED), store: 'seed', error: e.message };
      }
    }
    cache = { at: Date.now(), value };
    return value;
  };
}

/** Vite 플러그인: dev · preview 서버에 /api/onboarding/* 미들웨어를 붙인다 */
export function onboardingApi(env = process.env) {
  const loadSuggestions = createSuggestionLoader(env);

  const service = createOnboardingService(env);

  const send = (res, status, data) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(data));
  };
  const readJson = (req) =>
    new Promise((resolve, reject) => {
      let body = '';
      req.on('data', (d) => {
        body += d;
        if (body.length > 100_000) reject(new Error('요청이 너무 큽니다'));
      });
      req.on('end', () => {
        try {
          resolve(JSON.parse(body || '{}'));
        } catch {
          reject(new Error('JSON 형식이 아닙니다'));
        }
      });
      req.on('error', reject);
    });

  const middleware = async (req, res, next) => {
    const path = req.url?.split('?')[0];
    try {
      if (req.method === 'GET' && path === '/api/onboarding/suggestions') {
        return send(res, 200, await loadSuggestions());
      }
      if (req.method === 'POST' && path === '/api/onboarding/ask') {
        const { message, history, stream } = await readJson(req);
        const text = String(message ?? '')
          .trim()
          .slice(0, 500);
        if (!text) return send(res, 400, { error: 'message 가 비어 있습니다' });
        const turns = (Array.isArray(history) ? history : [])
          .filter((m) => (m?.from === 'user' || m?.from === 'ai') && typeof m.text === 'string')
          .slice(-6)
          .map((m) => ({
            from: m.from,
            text: m.text.slice(0, 2000),
            chunkIds: Array.isArray(m.chunkIds)
              ? m.chunkIds.filter((x) => typeof x === 'string').slice(0, 4)
              : [],
          }));
        if (!stream) return send(res, 200, await service.ask({ message: text, history: turns }));

        // 스트리밍(SSE): found → delta… → result. 끝에 오는 result 가 최종 답이다
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-store',
          connection: 'keep-alive',
        });
        const emit = (event, data) =>
          res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
        try {
          const result = await service.ask({
            message: text,
            history: turns,
            onEvent: ({ type, ...data }) => emit(type, data),
          });
          emit('result', result);
        } catch (e) {
          console.warn(`[onboarding] ${path}: ${e.message}`);
          emit('error', { error: e.message });
        }
        return res.end();
      }
      if (req.method === 'GET' && path === '/api/onboarding') {
        return send(res, 200, await service.getState());
      }
      if (req.method === 'POST' && path === '/api/onboarding/checklist') {
        const { itemId, done } = await readJson(req);
        return send(res, 200, await service.setCheck({ itemId: String(itemId ?? ''), done }));
      }
      const m = path?.match(/^\/api\/onboarding\/questions\/([^/]+)\/answer$/);
      if (req.method === 'POST' && m) {
        return send(
          res,
          200,
          await service.answerQuestion(decodeURIComponent(m[1]), await readJson(req)),
        );
      }
      if (req.method === 'POST' && path === '/api/onboarding/remind') {
        return send(res, 200, await service.remind());
      }
    } catch (e) {
      console.warn(`[onboarding] ${path}: ${e.message}`);
      return send(res, 500, { error: e.message });
    }
    return next();
  };

  return {
    name: 'onboarding-api',
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}
