import OpenAI from 'openai';
import { toResponseInputItems } from 'openai/lib/responses/ResponseInputItems';
import { z } from 'zod';

/**
 * OpenAI 제공자 — Responses API 함수 호출 반복 (기본값)
 *
 * - store: false — 인사 데이터가 OpenAI 서버에 응답 객체로 보관(기본 30일)되지 않게 한다.
 *   대신 previous_response_id 를 쓸 수 없으므로, 매 단계 response.output 전체(추론 항목 포함)를
 *   순서대로 다음 input 에 다시 넣는다 (OpenAI 문서: 추론 모델은 도구 결과와 함께 추론 항목을 돌려줘야 함).
 * - strict: false — 입력 검증은 서버가 zod 로 한다. 형식이 틀리면 오류 내용을 도구 결과로 돌려줘 다시 호출하게 한다.
 */
export const openaiProvider = {
  id: 'openai',
  label: 'OpenAI',
  keyName: 'OPENAI_API_KEY',
  get model() {
    return process.env.OPENAI_MODEL || 'gpt-6.2-astra';
  },
  hasCredentials: () => Boolean(process.env.OPENAI_API_KEY),

  async run({ system, prompt, tools, log, maxIterations = 40 }) {
    const client = new OpenAI();
    const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
    const toolDefs = tools.map((t) => ({
      type: 'function',
      name: t.name,
      description: t.description,
      parameters: toParameters(t.schema),
      strict: false,
    }));
    const input = [{ role: 'user', content: prompt }];

    for (let i = 0; i < maxIterations; i += 1) {
      const response = await client.responses.create({
        model: this.model,
        instructions: system,
        tools: toolDefs,
        input,
        reasoning: { effort: process.env.OPENAI_REASONING_EFFORT ?? 'high' },
        store: false,
      });

      if (response.status === 'incomplete') {
        throw new Error(`응답이 중간에 끊겼습니다 (${response.incomplete_details?.reason ?? '이유 미상'}).`);
      }
      const refusal = response.output
        .filter((o) => o.type === 'message')
        .flatMap((o) => o.content ?? [])
        .find((c) => c.type === 'refusal');
      if (refusal) throw new Error(`모델이 요청 처리를 거절했습니다: ${refusal.refusal}`);

      input.push(...toResponseInputItems(response.output));
      const calls = response.output.filter((o) => o.type === 'function_call');
      if (!calls.length) return;

      for (const call of calls) {
        input.push({
          type: 'function_call_output',
          call_id: call.call_id,
          output: await runTool(byName[call.name], call, log),
        });
      }
    }
    throw new Error(`도구 호출이 ${maxIterations}회를 넘어 중단했습니다.`);
  },

  describeError(err) {
    if (err instanceof OpenAI.AuthenticationError) {
      return 'OpenAI API 인증에 실패했습니다. 서버의 OPENAI_API_KEY 를 확인해 주세요.';
    }
    if (err instanceof OpenAI.RateLimitError) {
      return 'OpenAI API 요청 한도(또는 잔액)를 넘었습니다. 사용량과 결제 상태를 확인해 주세요.';
    }
    if (err instanceof OpenAI.APIError) {
      return `OpenAI API 오류 (${err.status ?? '연결'}): ${err.message}`;
    }
    return null;
  },
};

/** zod → 함수 parameters(JSON Schema). $schema 표기는 뺀다 */
function toParameters(schema) {
  const { $schema, ...json } = z.toJSONSchema(schema);
  return json;
}

async function runTool(tool, call, log) {
  if (!tool) return `알 수 없는 도구입니다: ${call.name}`;
  let args;
  try {
    args = JSON.parse(call.arguments || '{}');
  } catch {
    return '인자를 JSON 으로 해석할 수 없습니다. 형식을 고쳐 다시 호출하세요.';
  }
  const parsed = tool.schema.safeParse(args);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.') || '(전체)'}: ${i.message}`);
    return `입력 형식이 맞지 않습니다. 고쳐서 다시 호출하세요: ${JSON.stringify(issues)}`;
  }
  try {
    return String(await tool.run(parsed.data));
  } catch (err) {
    log('error', `${tool.name} 실행 오류: ${err.message}`);
    return `도구 실행 중 오류가 났습니다: ${err.message}`;
  }
}
