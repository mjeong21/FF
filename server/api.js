// 서버 측 API — Vite 개발/프리뷰 서버의 미들웨어로 동작한다 (vite.config.js 에서 등록). 설계: docs/api-design.md
// 키를 브라우저에 내보내지 않으려고 Supabase · 임베딩 · LiteLLM 호출을 여기서 한다. 로컬(127.0.0.1) 실행 전용이다.
//
// Overview · 업무 항목
//   GET    /api/overview                         지표 4개 · 미션 카드 · 오늘의 대기 목록
//   POST   /api/overview/reset { confirm: 'reset' }   데모 초기화 (업무 항목을 지우고 예시 데이터를 다시 넣는다)
//   GET    /api/work-items?mission=&stage=&due=&q=&limit=
//   POST   /api/work-items                       등록
//   GET    /api/work-items/<id>
//   PATCH  /api/work-items/<id>                  내용 수정
//   POST   /api/work-items/<id>/transition { to, decisionLabel? }   단계 전환
//   DELETE /api/work-items/<id>
// 채용 · 수습평가 · 원온원 · 오프보딩 (server/missionService.js)
//   GET   /api/recruiting                         PATCH /api/recruiting/jobs/<id> { requirements }
//   POST  /api/recruiting/resumes { files }       POST  /api/recruiting/analyze
//   PATCH /api/recruiting/candidates/<id> { hrNote?, leaderNote?, status? }
//   GET   /api/probation                          POST  /api/probation/targets/<id>/criteria/regenerate
//   POST  /api/probation/targets/<id>/criteria/confirm { items }
//   POST  /api/probation/targets/<id>/decision { status, note }
//   GET   /api/one-on-one                         POST  /api/one-on-one/sync
//   POST  /api/one-on-one/actions { title, owner, due, recordId? }   PATCH /api/one-on-one/actions/<id> { status }
//   GET   /api/offboarding                        PATCH /api/offboarding/report { hrText }
//   POST  /api/offboarding/report/deliver { hrText? }
//   POST  /api/missions/reset { confirm: 'reset' }   데모 초기화 (네 화면)
// 온보딩
//   GET  /api/onboarding/suggestions             제시질문
//   GET  /api/onboarding                         화면 전체 상태
//   POST /api/onboarding/ask { message, history, stream? }   답변 (+ 넘긴 질문). stream: true 면 SSE
//   POST /api/onboarding/checklist { itemId, done }
//   POST /api/onboarding/questions/<id>/answer { answer, source, scope }
//   POST /api/onboarding/remind
import { readFileSync } from 'node:fs';
import { createOnboardingService } from './onboardingService.js';
import { createMissionService } from './missionService.js';
import { ApiError, createOverviewService } from './overviewService.js';
import { selectAll, supabaseConfig } from './supabase.js';

const SEED = JSON.parse(
  readFileSync(new URL('./data/onboardingSuggestions.json', import.meta.url), 'utf8'),
);
const TTL = 60_000;
const API_PREFIXES = [
  '/api/overview',
  '/api/work-items',
  '/api/onboarding',
  '/api/recruiting',
  '/api/probation',
  '/api/one-on-one',
  '/api/offboarding',
  '/api/missions',
];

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

/** Vite 플러그인: dev · preview 서버에 /api/* 미들웨어를 붙인다 */
export function hrApi(env = process.env) {
  const loadSuggestions = createSuggestionLoader(env);

  // 온보딩의 미답변 질문은 Overview 의 업무 항목과 짝을 맞춘다: 넘기면 HR 검토 대기로 등록, 답을 등록하면 완료
  const linkId = (q) => `wi-q-${q.id}`;
  const tomorrow = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  const onboarding = createOnboardingService(env, {
    onEscalated: (q) =>
      overview.upsertLinked({
        id: linkId(q),
        mission: 'onboarding',
        subject: `온보딩 도우미 미답변 질문 · "${q.text}"`.slice(0, 200),
        detail: `${q.asker}${q.askerMeta ? ` (${q.askerMeta})` : ''} · ${q.reason}`,
        aiStatus: q.aiDraft ? 'AI 답변 초안' : '답변 근거 없음',
        decisionLabel: 'HR 답변 등록 필요',
        actionLabel: '답 등록',
        path: '/onboarding/questions',
        dueDate: tomorrow(),
        sourceRef: `onboarding_questions:${q.id}`,
      }),
    onAnswered: (q) => overview.completeLinked(linkId(q), 'HR 답변 등록 완료'),
  });
  const overview = createOverviewService(env, { onboardingSummary: () => onboarding.summary() });

  // 미션 화면에서 검토 단계가 바뀌면 Overview 의 업무 항목도 같은 단계로 맞춘다
  const missions = createMissionService(env, { onStage: (e) => overview.syncLinked(e) });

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
        if (body.length > 100_000) reject(new ApiError(413, 'too_large', '요청이 너무 큽니다'));
      });
      req.on('end', () => {
        try {
          const data = JSON.parse(body || '{}');
          if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error();
          resolve(data);
        } catch {
          reject(new ApiError(400, 'invalid_json', 'JSON 객체 형식이 아닙니다'));
        }
      });
      req.on('error', reject);
    });

  /** @returns true 면 처리함 */
  async function overviewRoutes(req, res, path, query) {
    const m = req.method;
    if (path === '/api/overview' && m === 'GET')
      return (send(res, 200, await overview.getOverview()), true);
    if (path === '/api/overview/reset' && m === 'POST') {
      const { confirm } = await readJson(req);
      if (confirm !== 'reset')
        throw new ApiError(
          400,
          'confirm_required',
          '본문에 { "confirm": "reset" } 을 넣어야 합니다 (업무 항목을 모두 지웁니다)',
        );
      return (send(res, 200, await overview.reset()), true);
    }
    if (path === '/api/work-items') {
      if (m === 'GET')
        return (send(res, 200, await overview.listItems(Object.fromEntries(query))), true);
      if (m === 'POST')
        return (send(res, 201, await overview.createItem(await readJson(req))), true);
      throw new ApiError(405, 'method_not_allowed', 'GET · POST 만 됩니다');
    }
    const item = path.match(/^\/api\/work-items\/([^/]+)(\/transition)?$/);
    if (!item) return false;
    const id = decodeURIComponent(item[1]);
    if (item[2]) {
      if (m !== 'POST') throw new ApiError(405, 'method_not_allowed', 'POST 만 됩니다');
      return (send(res, 200, await overview.transition(id, await readJson(req))), true);
    }
    if (m === 'GET') return (send(res, 200, await overview.getItem(id)), true);
    if (m === 'PATCH')
      return (send(res, 200, await overview.updateItem(id, await readJson(req))), true);
    if (m === 'DELETE') return (send(res, 200, await overview.deleteItem(id)), true);
    throw new ApiError(405, 'method_not_allowed', 'GET · PATCH · DELETE 만 됩니다');
  }

  /** @returns true 면 처리함 */
  async function onboardingRoutes(req, res, path) {
    if (req.method === 'GET' && path === '/api/onboarding/suggestions')
      return (send(res, 200, await loadSuggestions()), true);
    if (req.method === 'GET' && path === '/api/onboarding')
      return (send(res, 200, await onboarding.getState()), true);
    if (req.method === 'POST' && path === '/api/onboarding/checklist') {
      const { itemId, done } = await readJson(req);
      return (
        send(res, 200, await onboarding.setCheck({ itemId: String(itemId ?? ''), done })),
        true
      );
    }
    const answer = path.match(/^\/api\/onboarding\/questions\/([^/]+)\/answer$/);
    if (req.method === 'POST' && answer) {
      return (
        send(
          res,
          200,
          await onboarding.answerQuestion(decodeURIComponent(answer[1]), await readJson(req)),
        ),
        true
      );
    }
    if (req.method === 'POST' && path === '/api/onboarding/remind')
      return (send(res, 200, await onboarding.remind()), true);
    if (req.method === 'POST' && path === '/api/onboarding/ask') {
      const { message, history, stream } = await readJson(req);
      const text = String(message ?? '')
        .trim()
        .slice(0, 500);
      if (!text)
        throw new ApiError(400, 'invalid_input', '입력값을 확인하세요', {
          message: '질문을 입력하세요',
        });
      const turns = (Array.isArray(history) ? history : [])
        .filter((t) => (t?.from === 'user' || t?.from === 'ai') && typeof t.text === 'string')
        .slice(-6)
        .map((t) => ({
          from: t.from,
          text: t.text.slice(0, 2000),
          chunkIds: Array.isArray(t.chunkIds)
            ? t.chunkIds.filter((x) => typeof x === 'string').slice(0, 4)
            : [],
        }));
      if (!stream)
        return (send(res, 200, await onboarding.ask({ message: text, history: turns })), true);

      // 스트리밍(SSE): found → delta… → result. 끝에 오는 result 가 최종 답이다
      res.writeHead(200, {
        'content-type': 'text/event-stream; charset=utf-8',
        'cache-control': 'no-store',
        connection: 'keep-alive',
      });
      const emit = (event, data) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      try {
        const result = await onboarding.ask({
          message: text,
          history: turns,
          onEvent: ({ type, ...data }) => emit(type, data),
        });
        emit('result', result);
      } catch (e) {
        console.warn(`[api] ${path}: ${e.message}`);
        emit('error', { error: e.message });
      }
      return (res.end(), true);
    }
    return false;
  }

  /** @returns true 면 처리함 */
  async function missionRoutes(req, res, path) {
    const m = req.method;
    const body = () => readJson(req);
    const ok = async (data) => (send(res, 200, await data), true);
    const id = (re) => {
      const hit = path.match(re);
      return hit ? decodeURIComponent(hit[1]) : null;
    };
    let x;
    if (m === 'GET') {
      if (path === '/api/recruiting') return ok(missions.getRecruiting());
      if (path === '/api/probation') return ok(missions.getProbation());
      if (path === '/api/one-on-one') return ok(missions.getOneOnOne());
      if (path === '/api/offboarding') return ok(missions.getOffboarding());
      return false;
    }
    if (m === 'PATCH') {
      if ((x = id(/^\/api\/recruiting\/jobs\/([^/]+)$/)))
        return ok(missions.updateJob(x, await body()));
      if ((x = id(/^\/api\/recruiting\/candidates\/([^/]+)$/)))
        return ok(missions.updateCandidate(x, await body()));
      if ((x = id(/^\/api\/one-on-one\/actions\/([^/]+)$/)))
        return ok(missions.updateAction(x, await body()));
      if (path === '/api/offboarding/report') return ok(missions.saveReport(await body()));
      return false;
    }
    if (m !== 'POST') return false;
    if (path === '/api/recruiting/resumes') return ok(missions.addResumes(await body()));
    if (path === '/api/recruiting/analyze') return ok(missions.analyzeCandidates());
    if ((x = id(/^\/api\/probation\/targets\/([^/]+)\/criteria\/regenerate$/)))
      return ok(missions.regenerateCriteria(x));
    if ((x = id(/^\/api\/probation\/targets\/([^/]+)\/criteria\/confirm$/)))
      return ok(missions.confirmCriteria(x, await body()));
    if ((x = id(/^\/api\/probation\/targets\/([^/]+)\/decision$/)))
      return ok(missions.decideProbation(x, await body()));
    if (path === '/api/one-on-one/sync') return ok(missions.resync());
    if (path === '/api/one-on-one/actions')
      return (send(res, 201, await missions.createAction(await body())), true);
    if (path === '/api/offboarding/report/deliver') return ok(missions.deliverReport(await body()));
    if (path === '/api/missions/reset') {
      const { confirm } = await body();
      if (confirm !== 'reset')
        throw new ApiError(
          400,
          'confirm_required',
          '본문에 { "confirm": "reset" } 을 넣어야 합니다 (네 화면의 기록을 모두 지웁니다)',
        );
      return ok(missions.reset());
    }
    return false;
  }

  const middleware = async (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname.replace(/\/$/, '') || '/';
    if (!API_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) return next();
    try {
      const handled =
        (await overviewRoutes(req, res, path, url.searchParams)) ||
        (await onboardingRoutes(req, res, path)) ||
        (await missionRoutes(req, res, path));
      if (!handled)
        send(res, 404, {
          error: { code: 'not_found', message: `없는 API 입니다: ${req.method} ${path}` },
        });
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 500;
      if (status >= 500) console.warn(`[api] ${req.method} ${path}: ${e.message}`);
      if (res.headersSent) return res.end();
      send(res, status, {
        error: {
          code: e.code ?? 'server_error',
          message: e.message,
          ...(e.fields ? { fields: e.fields } : {}),
        },
      });
    }
  };

  return {
    name: 'hr-api',
    configureServer: (server) => void server.middlewares.use(middleware),
    configurePreviewServer: (server) => void server.middlewares.use(middleware),
  };
}
