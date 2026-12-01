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
//   POST  /api/recruiting/resumes { files, jobId? }   files: 파일 이름 또는 { name, text, applicantName? } (본문은 가려서 저장)
//   GET   /api/recruiting/resumes/<id>            PATCH /api/recruiting/resumes/<id> { maskedText }
//   POST  /api/recruiting/resumes/<id>/mask-confirm { extraPii? }   GET /api/recruiting/resumes/<id>/original (HR 만)
//   POST  /api/recruiting/analyze { candidateIds? }   분석 작업 등록
//   PATCH /api/recruiting/candidates/<id> { hrNote?, leaderNote?, status? }
//   GET   /api/probation                          POST  /api/probation/targets/<id>/criteria/regenerate
//   POST  /api/probation/targets/<id>/criteria/confirm { items }
//   POST  /api/probation/targets/<id>/decision { status, note }
//   GET   /api/probation/reviews                  PUT   /api/probation/reviews/<id> { …평가 기록 }
//   POST  /api/probation/llm { system, input, schema } → { text, model }   (OpenAI)
//   GET   /api/one-on-one                         POST  /api/one-on-one/sync
//   POST  /api/one-on-one/actions { title, owner, due, recordId? }   PATCH /api/one-on-one/actions/<id> { status }
//   GET   /api/offboarding                        PATCH /api/offboarding/report { hrText }
//   POST  /api/offboarding/report/deliver { hrText? }
//   POST  /api/missions/reset { confirm: 'reset' }   데모 초기화 (네 화면)
// 온보딩
//   GET  /api/onboarding/suggestions             제시질문
//   GET  /api/onboarding                         화면 전체 상태
//   POST /api/onboarding/ask { message, history, stream? }   답변 (+ 넘긴 질문). stream: true 면 SSE
//   POST /api/onboarding/checklist { itemId, done, doneBy? }
//   GET  /api/onboarding/hires/<id>/checklist?owner=&phase=   입사자 한 명의 전체 체크리스트 (HR 용)
//   POST /api/onboarding/questions/<id>/answer { answer, source, scope }
//   POST /api/onboarding/remind
// 백엔드 작업 (server/jobs/, 설계: docs/jobs-design.md)
//   GET  /api/jobs?type=&status=&targetRef=      GET  /api/jobs/<id>
//   POST /api/jobs/<id>/cancel                   POST /api/jobs/<id>/retry
//   GET  /api/cron                               POST /api/cron/<name>/run   일정 하나를 지금 한 번
//   GET  /api/notifications?sourceRef=&status=&kind=   쌓인 알림 (보내는 방법은 지금 기록만: log)
import { readFileSync } from 'node:fs';
import { createProbationReviews } from './probationReviews.js';
import { createServices } from './compose.js';
import { ApiError } from './overviewService.js';
import { checkRole } from './roles.js';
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
  '/api/missions',
  '/api/jobs',
  '/api/notifications',
  '/api/cron',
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

  const services = createServices(env);
  const probation = createProbationReviews(env);
  const { onboarding, overview, missions, queue, outbox } = services;

  const send = (res, status, data) => {
    res.statusCode = status;
    res.setHeader('content-type', 'application/json; charset=utf-8');
    res.setHeader('cache-control', 'no-store');
    res.end(JSON.stringify(data));
  };
  const readJson = (req, limit = 100_000) =>
    new Promise((resolve, reject) => {
      let body = '';
      req.on('data', (d) => {
        body += d;
        if (body.length > limit) reject(new ApiError(413, 'too_large', '요청이 너무 큽니다'));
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
  async function onboardingRoutes(req, res, path, query) {
    const hireList = path.match(/^\/api\/onboarding\/hires\/([^/]+)\/checklist$/);
    if (req.method === 'GET' && hireList)
      return (
        send(
          res,
          200,
          await onboarding.hireChecklist(
            decodeURIComponent(hireList[1]),
            Object.fromEntries(query),
          ),
        ),
        true
      );
    if (req.method === 'GET' && path === '/api/onboarding/suggestions')
      return (send(res, 200, await loadSuggestions()), true);
    if (req.method === 'GET' && path === '/api/onboarding')
      return (send(res, 200, await onboarding.getState()), true);
    if (req.method === 'POST' && path === '/api/onboarding/checklist') {
      const { itemId, done, doneBy } = await readJson(req);
      return (
        send(
          res,
          200,
          await onboarding.setCheck(
            { itemId: String(itemId ?? ''), done, doneBy },
            { role: req.hrRole },
          ),
        ),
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
    const ctx = { role: req.hrRole };
    // 수습평가 화면의 진행 기록(Supabase probation_reviews)과 AI 호출(OpenAI). server/probationReviews.js
    if (m === 'GET' && path === '/api/probation/reviews')
      return ok(probation.list().then((r) => ({ ...r, ai: probation.aiInfo() })));
    if (m === 'PUT' && (x = id(/^\/api\/probation\/reviews\/([^/]+)$/)))
      return ok(probation.save(x, await readJson(req, 1_000_000), ctx));
    if (m === 'POST' && path === '/api/probation/llm')
      return ok(probation.generate(await readJson(req, 1_000_000)));
    if (m === 'GET') {
      if ((x = id(/^\/api\/recruiting\/resumes\/([^/]+)\/original$/)))
        return ok(missions.getOriginal(x, ctx));
      if ((x = id(/^\/api\/recruiting\/resumes\/([^/]+)$/))) return ok(missions.getResume(x));
      if (path === '/api/recruiting') return ok(missions.getRecruiting());
      if (path === '/api/probation') return ok(missions.getProbation());
      if (path === '/api/one-on-one') return ok(missions.getOneOnOne());
      if (path === '/api/offboarding') return ok(missions.getOffboarding());
      return false;
    }
    if (m === 'PATCH') {
      if ((x = id(/^\/api\/recruiting\/jobs\/([^/]+)$/)))
        return ok(missions.updateJob(x, await body()));
      if ((x = id(/^\/api\/recruiting\/resumes\/([^/]+)$/)))
        return ok(missions.updateMaskedText(x, await body()));
      if ((x = id(/^\/api\/recruiting\/candidates\/([^/]+)$/)))
        return ok(missions.updateCandidate(x, await body(), ctx));
      if ((x = id(/^\/api\/one-on-one\/actions\/([^/]+)$/)))
        return ok(missions.updateAction(x, await body()));
      if (path === '/api/offboarding/report') return ok(missions.saveReport(await body()));
      return false;
    }
    if (m !== 'POST') return false;
    // 이력서 본문을 받으므로 이 경로만 1MB 까지 받는다
    if (path === '/api/recruiting/resumes')
      return ok(missions.addResumes(await readJson(req, 1_000_000)));
    if ((x = id(/^\/api\/recruiting\/resumes\/([^/]+)\/mask-confirm$/)))
      return ok(missions.confirmMask(x, await body(), ctx));
    if (path === '/api/recruiting/analyze')
      return ok(missions.analyzeCandidates(await body(), ctx));
    if ((x = id(/^\/api\/probation\/targets\/([^/]+)\/criteria\/regenerate$/)))
      return ok(missions.regenerateCriteria(x, ctx));
    if ((x = id(/^\/api\/probation\/targets\/([^/]+)\/criteria\/confirm$/)))
      return ok(missions.confirmCriteria(x, await body()));
    if ((x = id(/^\/api\/probation\/targets\/([^/]+)\/decision$/)))
      return ok(missions.decideProbation(x, await body()));
    if (path === '/api/one-on-one/sync') return ok(missions.resync(ctx));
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

  /** @returns true 면 처리함 */
  async function jobRoutes(req, res, path, query) {
    const m = req.method;
    if (path === '/api/cron') {
      if (m !== 'GET') throw new ApiError(405, 'method_not_allowed', 'GET 만 됩니다');
      return (
        send(res, 200, {
          items: await services.cron.status(),
          worker: await services.workerStatus(),
        }),
        true
      );
    }
    const cronRun = path.match(/^\/api\/cron\/([^/]+)\/run$/);
    if (cronRun) {
      if (m !== 'POST') throw new ApiError(405, 'method_not_allowed', 'POST 만 됩니다');
      const run = await services.cron.runNow(decodeURIComponent(cronRun[1]));
      services.kick(); // 방금 쌓인 알림 · 작업을 워커가 없을 때도 처리한다
      return (send(res, 200, { run }), true);
    }
    if (path === '/api/notifications') {
      if (m !== 'GET') throw new ApiError(405, 'method_not_allowed', 'GET 만 됩니다');
      const items = await outbox.list(Object.fromEntries(query));
      return (send(res, 200, { items, channel: outbox.channel }), true);
    }
    if (path === '/api/jobs') {
      if (m !== 'GET') throw new ApiError(405, 'method_not_allowed', 'GET 만 됩니다');
      const items = await queue.list(Object.fromEntries(query));
      return (send(res, 200, { items, worker: await services.workerStatus() }), true);
    }
    const hit = path.match(/^\/api\/jobs\/([^/]+)(?:\/(cancel|retry))?$/);
    if (!hit) return false;
    const id = decodeURIComponent(hit[1]);
    if (!hit[2]) {
      if (m !== 'GET') throw new ApiError(405, 'method_not_allowed', 'GET 만 됩니다');
      return (send(res, 200, await queue.get(id)), true);
    }
    if (m !== 'POST') throw new ApiError(405, 'method_not_allowed', 'POST 만 됩니다');
    return (send(res, 200, await (hit[2] === 'cancel' ? queue.cancel(id) : queue.retry(id))), true);
  }

  const middleware = async (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    const path = url.pathname.replace(/\/$/, '') || '/';
    if (!API_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`))) return next();
    try {
      // 역할 확인(server/roles.js): 헤더가 없으면 지금처럼 통과한다
      const acted = checkRole(req, path, env);
      req.hrRole = acted.role;
      const handled =
        (await overviewRoutes(req, res, path, url.searchParams)) ||
        (await onboardingRoutes(req, res, path, url.searchParams)) ||
        (await missionRoutes(req, res, path)) ||
        (await jobRoutes(req, res, path, url.searchParams));
      if (handled && acted.checked && acted.role)
        services.audit.record({
          resourceRef: path,
          action: `${req.method} ${path.split('/').slice(2, 3)[0]}`,
          role: acted.role,
        });
      if (!handled)
        send(res, 404, {
          error: { code: 'not_found', message: `없는 API 입니다: ${req.method} ${path}` },
        });
    } catch (e) {
      const status = e instanceof ApiError || Number.isInteger(e?.status) ? e.status : 500;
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
