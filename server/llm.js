// LiteLLM 게이트웨이(OpenAI 호환) 호출. 온보딩 도우미와 백엔드 작업(server/jobs/)이 같이 쓴다.
// 게이트웨이 뒤의 실제 모델은 Claude 뿐이다(services/litellm/config.yaml). 주소·키·모델은 도우미와 같은 변수를 읽는다.
//   ONBOARDING_LITELLM_URL (기본 http://127.0.0.1:19060) · ONBOARDING_LITELLM_KEY · ONBOARDING_LLM_MODEL

export function createLlm(env = process.env) {
  const url = (env.ONBOARDING_LITELLM_URL ?? 'http://127.0.0.1:19060').replace(/\/$/, '');
  const key = env.ONBOARDING_LITELLM_KEY ?? env.LITELLM_MASTER_KEY ?? '';
  const auth = key ? { authorization: `Bearer ${key}` } : {};
  let model = env.ONBOARDING_LLM_MODEL ?? null;

  /** 모델 이름을 지정하지 않았으면 게이트웨이 목록에서 고른다 (시험용 mock 제외) */
  async function pickModel() {
    if (model) return model;
    const r = await fetch(`${url}/v1/models`, { headers: auth, signal: AbortSignal.timeout(2000) });
    if (!r.ok) throw new Error(`LiteLLM /v1/models ${r.status}`);
    const ids = (await r.json()).data.map((m) => m.id);
    model = ids.find((id) => !/mock/i.test(id)) ?? null;
    if (!model) throw new Error('LiteLLM 에 쓸 수 있는 모델이 없습니다');
    return model;
  }

  /** 한 번 묻고 글 전체를 받는다 (스트리밍 없음). 게이트웨이를 못 쓰면 던진다 */
  async function complete({ system, user, maxTokens = 1200, timeout = 90000 }) {
    const used = await pickModel();
    let r;
    try {
      r = await fetch(`${url}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...auth },
        body: JSON.stringify({
          model: used,
          max_tokens: maxTokens,
          temperature: 0,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
        signal: AbortSignal.timeout(timeout),
      });
    } catch (e) {
      throw new Error(
        `LiteLLM 게이트웨이에 연결하지 못했습니다 (${url}): ${e.cause?.code ?? e.message}`,
      );
    }
    if (!r.ok) throw new Error(`LiteLLM ${r.status}: ${(await r.text()).slice(0, 200)}`);
    const text = String((await r.json()).choices?.[0]?.message?.content ?? '').trim();
    if (!text) throw new Error('LLM 이 빈 응답을 냈습니다');
    return { text, model: used };
  }

  /**
   * JSON 으로 답하게 하고 모양을 검사한다. validate 는 정리한 값을 돌려주거나 던진다.
   * 모양이 맞지 않으면 던진다 — 부르는 쪽(작업)이 대상 기록을 건드리지 않고 재시도한다
   */
  async function completeJson({ validate, ...ask }) {
    const { text, model: used } = await complete(ask);
    const from = text.indexOf('{');
    const to = text.lastIndexOf('}');
    if (from < 0 || to <= from) throw new Error('LLM 응답에 JSON 이 없습니다');
    let data;
    try {
      data = JSON.parse(text.slice(from, to + 1));
    } catch {
      throw new Error('LLM 응답이 JSON 형식이 아닙니다');
    }
    return { data: validate(data), model: used };
  }

  return { url, auth, pickModel, complete, completeJson };
}
