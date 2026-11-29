// Claude 로컬 브리지 — 이 PC 에 로그인된 Claude Code CLI(`claude -p`)를 OpenAI 호환 API 로 감싼다. 기본 127.0.0.1:19065
//   npm run claude-local
// LiteLLM 게이트웨이(:19060)가 이 서버를 모델로 연결한다 (services/litellm/config.yaml). API 키가 필요 없다.
// 모델은 여전히 Anthropic 의 Claude 다 — 이 PC 에서 도는 것은 CLI 이고, 추론은 로그인된 계정으로 Anthropic 에서 한다.
//   POST /v1/chat/completions { model: 'sonnet' | 'haiku' | 'opus', messages: [{ role, content }], stream? }
//        stream: true 면 글자가 만들어지는 대로 SSE(chat.completion.chunk)로 보낸다
//   GET  /v1/models · GET /health
import { spawn } from 'node:child_process';
import http from 'node:http';
import { tmpdir } from 'node:os';

const HOST = process.env.HOST ?? '127.0.0.1';
const PORT = Number(process.env.CLAUDE_LOCAL_PORT ?? 19065);
const CLAUDE_BIN = process.env.CLAUDE_BIN ?? 'claude';
const EFFORT = process.env.CLAUDE_LOCAL_EFFORT ?? 'low';
const TIMEOUT_MS = Number(process.env.CLAUDE_LOCAL_TIMEOUT_MS ?? 60_000);
const MODELS = ['sonnet', 'haiku', 'opus'];

/**
 * claude -p 를 실행한다. 글자가 나올 때마다 onDelta(text) 를 부르고, 끝나면 전체 글과 사용량을 돌려준다.
 * @returns {{done: Promise<{text: string, usage: object}>, kill: () => void}}
 */
function runClaude({ model, system, prompt, onDelta }) {
  // 키 환경 변수가 있으면 CLI 가 로그인 대신 API 키를 쓰므로 지운다. 바깥 Claude Code 세션의 표시도 넘기지 않는다
  const env = { ...process.env };
  for (const k of [
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_AUTH_TOKEN',
    'CLAUDECODE',
    'CLAUDE_CODE_ENTRYPOINT',
  ])
    delete env[k];
  const args = [
    '-p',
    '--model',
    model,
    '--effort',
    EFFORT,
    '--output-format',
    'stream-json',
    '--include-partial-messages',
    '--verbose',
    '--tools',
    '', // 도구 없이 문장만 쓴다
    '--system-prompt',
    system || '간결하게 답하세요.',
    '--setting-sources',
    '',
    '--strict-mcp-config',
    '--no-session-persistence',
  ];
  // 프로젝트의 CLAUDE.md 를 읽지 않도록 임시 폴더에서 실행한다
  const child = spawn(CLAUDE_BIN, args, { cwd: tmpdir(), env, stdio: ['pipe', 'pipe', 'pipe'] });
  const done = new Promise((resolve, reject) => {
    let buf = '';
    let err = '';
    let streamed = '';
    let result = null;
    const timer = setTimeout(() => child.kill(), TIMEOUT_MS);
    child.stderr.setEncoding('utf8').on('data', (d) => (err += d));
    child.stdout.setEncoding('utf8').on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i).trim();
        buf = buf.slice(i + 1);
        if (!line) continue;
        let ev;
        try {
          ev = JSON.parse(line);
        } catch {
          continue;
        }
        if (
          ev.type === 'stream_event' &&
          ev.event?.type === 'content_block_delta' &&
          ev.event.delta?.type === 'text_delta'
        ) {
          streamed += ev.event.delta.text;
          onDelta?.(ev.event.delta.text);
        } else if (ev.type === 'result') result = ev;
      }
    });
    child.on('error', (e) => {
      clearTimeout(timer);
      reject(new Error(`claude CLI 를 실행하지 못했습니다 (${CLAUDE_BIN}): ${e.message}`));
    });
    child.on('close', (code) => {
      clearTimeout(timer);
      if (!result || result.is_error || typeof result.result !== 'string') {
        return reject(
          new Error(
            `claude CLI 실패 (exit ${code}): ${String(result?.result ?? err).slice(0, 300)}`,
          ),
        );
      }
      // 조각으로 받지 못했으면 마지막에 한 번에 보낸다
      if (!streamed && result.result) onDelta?.(result.result);
      resolve({ text: result.result, usage: result.usage ?? {} });
    });
  });
  child.stdin.end(prompt);
  return { done, kill: () => child.exitCode === null && child.kill() };
}

const textOf = (content) =>
  typeof content === 'string' ? content : (content ?? []).map((p) => p.text ?? '').join('');

const send = (res, status, data) => {
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(data));
};

http
  .createServer((req, res) => {
    const path = req.url.split('?')[0];
    if (req.method === 'GET' && path === '/health') return send(res, 200, { status: 'ok' });
    if (req.method === 'GET' && path === '/v1/models') {
      return send(res, 200, {
        object: 'list',
        data: MODELS.map((id) => ({ id, object: 'model', owned_by: 'claude-code-cli' })),
      });
    }
    if (req.method !== 'POST' || path !== '/v1/chat/completions')
      return send(res, 404, { error: { message: 'not found' } });

    let body = '';
    req.on('data', (d) => (body += d));
    req.on('end', async () => {
      const started = Date.now();
      let firstAt = null;
      try {
        const { model = 'sonnet', messages = [], stream = false } = JSON.parse(body || '{}');
        if (!MODELS.includes(model))
          return send(res, 400, {
            error: { message: `모르는 모델: ${model} (${MODELS.join(' | ')})` },
          });
        const system = messages
          .filter((m) => m.role === 'system')
          .map((m) => textOf(m.content))
          .join('\n\n');
        const turns = messages.filter((m) => m.role !== 'system');
        const earlier = turns
          .slice(0, -1)
          .map((m) => `${m.role === 'user' ? '사용자' : '도우미'}: ${textOf(m.content)}`)
          .join('\n\n');
        const prompt =
          (earlier ? `<이전 대화>\n${earlier}\n</이전 대화>\n\n` : '') +
          textOf(turns.at(-1)?.content);
        if (!prompt.trim())
          return send(res, 400, { error: { message: 'messages 가 비어 있습니다' } });

        const id = `chatcmpl-local-${Date.now()}`;
        const created = Math.floor(Date.now() / 1000);
        const chunk = (delta, finish = null) =>
          `data: ${JSON.stringify({ id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`;

        if (stream) {
          res.writeHead(200, {
            'content-type': 'text/event-stream; charset=utf-8',
            'cache-control': 'no-cache',
            connection: 'keep-alive',
          });
          res.write(chunk({ role: 'assistant', content: '' }));
        }
        const run = runClaude({
          model,
          system,
          prompt,
          onDelta: (t) => {
            firstAt ??= Date.now();
            if (stream) res.write(chunk({ content: t }));
          },
        });
        res.on('close', () => run.kill()); // 요청이 끊기면 CLI 도 멈춘다

        try {
          const { text, usage } = await run.done;
          console.log(
            `[claude-local] ${model}${stream ? ' stream' : ''} 첫 글자 ${firstAt ? firstAt - started : '-'}ms · 전체 ${Date.now() - started}ms`,
          );
          if (stream) {
            res.write(chunk({}, 'stop'));
            return res.end('data: [DONE]\n\n');
          }
          send(res, 200, {
            id,
            object: 'chat.completion',
            created,
            model,
            choices: [
              { index: 0, message: { role: 'assistant', content: text }, finish_reason: 'stop' },
            ],
            usage: {
              prompt_tokens: usage.input_tokens ?? 0,
              completion_tokens: usage.output_tokens ?? 0,
              total_tokens: (usage.input_tokens ?? 0) + (usage.output_tokens ?? 0),
            },
          });
        } catch (e) {
          if (!stream) throw e;
          console.warn(`[claude-local] 실패 ${Date.now() - started}ms: ${e.message}`);
          res.write(
            `data: ${JSON.stringify({ error: { message: e.message, type: 'claude_cli_error' } })}\n\n`,
          );
          res.end();
        }
      } catch (e) {
        console.warn(`[claude-local] 실패 ${Date.now() - started}ms: ${e.message}`);
        if (!res.headersSent)
          send(res, 502, { error: { message: e.message, type: 'claude_cli_error' } });
        else res.end();
      }
    });
  })
  .listen(PORT, HOST, () =>
    console.log(`Claude 로컬 브리지: http://${HOST}:${PORT} (claude -p, effort ${EFFORT})`),
  );
