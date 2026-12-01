import Anthropic from '@anthropic-ai/sdk';
import { betaZodTool } from '@anthropic-ai/sdk/helpers/beta/zod';

/**
 * Claude 제공자 — Messages API + SDK Tool Runner (AI_PROVIDER=anthropic 일 때)
 * 입력 검증은 betaZodTool 이 zod 스키마로 한다.
 */
export const anthropicProvider = {
  id: 'anthropic',
  label: 'Claude',
  keyName: 'ANTHROPIC_API_KEY',
  get model() {
    return process.env.ANTHROPIC_MODEL || 'claude-opus-5-5';
  },
  hasCredentials: () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN),

  async run({ system, prompt, tools, maxIterations = 40 }) {
    const client = new Anthropic();
    const runner = client.beta.messages.toolRunner({
      model: this.model,
      max_tokens: 16000,
      max_iterations: maxIterations,
      output_config: { effort: 'high' },
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system,
      tools: tools.map((t) =>
        betaZodTool({ name: t.name, description: t.description, inputSchema: t.schema, run: t.run }),
      ),
      messages: [{ role: 'user', content: prompt }],
    });

    let last = null;
    for await (const message of runner) {
      last = message;
      if (message.stop_reason === 'refusal') {
        throw new Error('모델이 요청 처리를 거절했습니다. 입력 데이터를 확인해 주세요.');
      }
    }
    if (last?.stop_reason === 'max_tokens') {
      throw new Error('응답이 길이 제한에 걸려 중단되었습니다.');
    }
  },

  describeError(err) {
    if (err instanceof Anthropic.AuthenticationError) {
      return 'Claude API 인증에 실패했습니다. 서버의 ANTHROPIC_API_KEY 를 확인해 주세요.';
    }
    if (err instanceof Anthropic.RateLimitError) {
      return 'Claude API 요청 한도를 넘었습니다. 잠시 뒤 다시 실행해 주세요.';
    }
    if (err instanceof Anthropic.APIError) {
      return `Claude API 오류 (${err.status ?? '연결'}): ${err.message}`;
    }
    return null;
  },
};
