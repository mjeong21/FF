// 온보딩 도우미 답변: 규정 색인에서 근거 문단을 찾고, 답할 수 있는지는 규칙이 정한다. LLM 은 문장만 쓴다.
//   1) 질문만으로 검색 → 2) 약하면 앞 대화와 이어지는 질문으로 보고 앞 답변의 근거 + 앞 질문을 함께 검색
//   3) 근거가 약하면 답을 만들지 않고 HR 담당자에게 넘긴다 (kind: 'none')
//   4) LiteLLM 게이트웨이(:19060)로 문장을 만든다. 게이트웨이가 없거나 실패하면 규정 원문을 그대로 인용한다
// 「문서끼리 어긋남」 표시가 붙은 문단을 쓴 답은 단정하지 않고 HR 확인으로 함께 넘긴다 (escalate: true).
import { coverage, createKb, keywords } from './onboardingKb.js';

// 근거로 인정하는 기준 (scripts/eval-onboarding.mjs 의 질문 세트로 맞춘 값)
const SIM_STRONG = 0.56; // 벡터 유사도가 이 이상이면 근거로 본다
const SIM_WEAK = 0.5; // 이 이상이고 BM25 도 강하면(1순위) 근거로 본다
const BM25_STRONG = 8;
const BM25_ONLY = 9; // 임베딩 서버가 없을 때 BM25 만으로 인정하는 점수
const FOLLOWUP_COVERAGE = 0.5; // 이어지는 질문: 질문의 주제어 절반 이상이 근거 문단에 있어야 한다

const passes = (h, rank) =>
  h.sim === null
    ? h.bm25 >= BM25_ONLY && rank === 0
    : h.sim >= SIM_STRONG || (h.sim >= SIM_WEAK && h.bm25 >= BM25_STRONG && rank === 0);

const label = (c) => `${c.doc_title} › ${c.section}`;
export const HR_FILE = 'HR 등록 답변';
const fileLabel = (c) =>
  c.file === HR_FILE
    ? `${HR_FILE}${c.notes?.hr_source ? ` · ${c.notes.hr_source}` : ''}`
    : `${c.file.split('/').pop()} · ${c.section}`;

/** 표 · 목록이 섞인 규정 원문을 말풍선에 넣을 수 있게 줄 단위 글로 바꾼다 */
function toPlainText(chunk) {
  const body = chunk.content.split('\n').slice(1).join('\n'); // 첫 줄은 색인용 제목
  return body
    .split('\n')
    .filter((l) => !/^\s*\|?\s*:?-{2,}/.test(l))
    .map((l) => {
      const t = l.trim();
      if (!t.startsWith('|')) return t.replace(/\*\*/g, '').replace(/`/g, '');
      const cells = t
        .split('|')
        .slice(1, -1)
        .map((c) => c.trim().replace(/\*\*/g, '').replace(/`/g, ''));
      return `- ${cells.filter(Boolean).join(' / ')}`;
    })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

const SYSTEM = `당신은 신규 입사자의 질문에 사내 규정으로 답하는 온보딩 도우미입니다.
규칙:
- <규정> 안의 문단에 적힌 내용만으로 답합니다. 규정에 없는 내용 · 숫자 · 날짜 · 절차를 만들지 않습니다. 일반 상식으로 채우지 않습니다.
- 문단으로 질문에 답할 수 없으면 다른 말 없이 정확히 NO_ANSWER 만 출력합니다. 주제가 비슷한 문단이 있어도 질문한 내용 자체가 없으면 NO_ANSWER 입니다.
- <대화>는 질문이 무엇을 가리키는지 알기 위해서만 봅니다. 대화 속 이전 답변을 근거로 쓰지 않습니다.
- 문단에 [주의]가 붙어 있으면 그 내용을 답에 그대로 반영합니다. 「문서끼리 다름」이면 양쪽 내용을 모두 전하고 어느 쪽이 맞다고 단정하지 않습니다. 「시행 예정」이면 시행일 전과 후를 모두 알려 줍니다.
- 한국어 존댓말로, 2~5문장 또는 짧은 번호 목록으로 답합니다. 마크다운 표와 굵은 글씨는 쓰지 않습니다.
- 마지막 줄에 실제로 근거로 쓴 문단 번호를 SOURCES: 1,3 형식으로 적습니다.`;

function buildPrompt(message, history, hits) {
  const talk = history
    .slice(-4)
    .map((m) => `${m.from === 'user' ? '입사자' : '도우미'}: ${String(m.text ?? '').slice(0, 300)}`)
    .join('\n');
  const passages = hits
    .map((h, i) => {
      const n = h.chunk.notes;
      const warn = [
        n?.conflict ? `[주의 · 문서끼리 다름] ${n.conflict}` : '',
        n?.pending_change ? `[주의 · 시행 예정] ${n.pending_change}` : '',
      ]
        .filter(Boolean)
        .join('\n');
      return `[${i + 1}] ${label(h.chunk)}${h.chunk.last_modified ? ` (최종 수정 ${h.chunk.last_modified})` : ''}\n${toPlainText(h.chunk)}${warn ? `\n${warn}` : ''}`;
    })
    .join('\n\n');
  return `${talk ? `<대화>\n${talk}\n</대화>\n\n` : ''}<규정>\n${passages}\n</규정>\n\n질문: ${message}`;
}

export function createChat(env = process.env, kb = createKb(env)) {
  const llmUrl = (env.ONBOARDING_LITELLM_URL ?? 'http://127.0.0.1:19060').replace(/\/$/, '');
  const llmKey = env.ONBOARDING_LITELLM_KEY ?? env.LITELLM_MASTER_KEY ?? '';
  const auth = llmKey ? { authorization: `Bearer ${llmKey}` } : {};
  let model = env.ONBOARDING_LLM_MODEL ?? null;

  /** 모델 이름을 지정하지 않았으면 게이트웨이 목록에서 고른다 (시험용 mock 제외) */
  async function pickModel() {
    if (model) return model;
    const r = await fetch(`${llmUrl}/v1/models`, {
      headers: auth,
      signal: AbortSignal.timeout(2000),
    });
    if (!r.ok) throw new Error(`LiteLLM /v1/models ${r.status}`);
    const ids = (await r.json()).data.map((m) => m.id);
    model = ids.find((id) => !/mock/i.test(id)) ?? null;
    if (!model) throw new Error('LiteLLM 에 쓸 수 있는 모델이 없습니다');
    return model;
  }

  /** 지금까지 받은 글에서 화면에 내보내도 되는 부분 — NO_ANSWER 와 끝의 SOURCES: 줄은 내보내지 않는다 */
  function visible(out) {
    if ('NO_ANSWER'.startsWith(out.trim().slice(0, 9)) && out.trim().length <= 9) return '';
    if (out.includes('NO_ANSWER')) return '';
    const at = out.indexOf('SOURCES:');
    if (at >= 0) return out.slice(0, at).trimEnd();
    // 마지막 줄이 SOURCES: 의 앞부분일 수 있으면 그 줄은 아직 내보내지 않는다
    const nl = out.lastIndexOf('\n');
    const lastLine = out.slice(nl + 1).trim();
    if (lastLine && 'SOURCES:'.startsWith(lastLine)) return out.slice(0, Math.max(nl, 0)).trimEnd();
    return out.trimEnd();
  }

  /**
   * @param {(text: string) => void} [onDelta] 있으면 스트리밍으로 받아 글자가 늘어날 때마다 새 조각을 넘긴다
   * @returns {Promise<{text: string, used: number[]} | 'NO_ANSWER' | null>} null = 게이트웨이를 쓸 수 없음
   */
  async function writeWithLlm(message, history, hits, onDelta) {
    let sent = '';
    try {
      const r = await fetch(`${llmUrl}/v1/chat/completions`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...auth },
        body: JSON.stringify({
          model: await pickModel(),
          max_tokens: 700,
          temperature: 0,
          stream: Boolean(onDelta),
          messages: [
            { role: 'system', content: SYSTEM },
            { role: 'user', content: buildPrompt(message, history, hits) },
          ],
        }),
        signal: AbortSignal.timeout(60000),
      });
      if (!r.ok) throw new Error(`LiteLLM ${r.status}: ${(await r.text()).slice(0, 200)}`);

      let out = '';
      if (onDelta) {
        const dec = new TextDecoder();
        let buf = '';
        for await (const part of r.body) {
          buf += dec.decode(part, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i).trim();
            buf = buf.slice(i + 1);
            if (!line.startsWith('data:') || line.includes('[DONE]')) continue;
            const ev = JSON.parse(line.slice(5));
            if (ev.error) throw new Error(ev.error.message ?? 'LLM 스트림 오류');
            out += ev.choices?.[0]?.delta?.content ?? '';
            const show = visible(out);
            if (show.length > sent.length && show.startsWith(sent)) {
              onDelta(show.slice(sent.length));
              sent = show;
            }
          }
        }
        out = out.trim();
      } else {
        out = String((await r.json()).choices?.[0]?.message?.content ?? '').trim();
      }
      if (!out) throw new Error('빈 응답');
      if (out.includes('NO_ANSWER')) return 'NO_ANSWER';
      const m = out.match(/\n?\s*SOURCES:\s*([0-9,\s]*)\s*$/);
      const used = (m?.[1] ?? '')
        .split(',')
        .map((x) => Number(x.trim()) - 1)
        .filter((i) => Number.isInteger(i) && i >= 0 && i < hits.length);
      return {
        text: (m ? out.slice(0, m.index) : out).trim(),
        used: used.length ? [...new Set(used)] : [0],
      };
    } catch (e) {
      if (!/fetch failed|ECONNREFUSED/.test(`${e.message} ${e.cause?.code ?? ''}`)) {
        console.warn(`[onboarding] LLM 호출 실패 — 규정 원문으로 답합니다: ${e.message}`);
      }
      return null;
    }
  }

  /**
   * @param {{message: string, history?: Array<{from: 'user'|'ai', text: string, chunkIds?: string[]}>}} input
   * onEvent 를 주면 진행 상황을 알린다: { type: 'found', count, titles } → { type: 'delta', text }…
   *   (마지막 결과가 kind 'none' 이거나 mode 'quote' 면 화면은 그때까지 받은 delta 를 버린다)
   * @returns kind 'answer' → { text, sources: [{id, label, file}], notice?, escalate?, mode: 'llm'|'quote', followup }
   *          kind 'none'   → { reason }  답을 만들지 않고 HR 담당자에게 넘긴다
   */
  async function answer({ message, history = [], onEvent }) {
    const direct = await kb.search(message, { limit: 4 });
    if (!direct.hits.length)
      return {
        kind: 'none',
        reason: '규정 색인을 읽지 못함',
        debug: { store: direct.store, error: direct.error },
      };

    const prevUser = [...history].reverse().find((m) => m.from === 'user');
    const prevAi = [...history].reverse().find((m) => m.from === 'ai' && m.chunkIds?.length);
    const carried = prevAi ? await kb.byIds(prevAi.chunkIds) : [];
    const kws = keywords(message);
    const without = (list, base) =>
      list.filter((h) => !base.some((c) => c.chunk.id === h.chunk.id));

    let hits = direct.hits;
    let followup = false;
    if (!hits.some(passes)) {
      // 질문만으로는 근거가 약하다 → 앞 대화와 이어지는 질문인지 본다
      if (!prevUser)
        return {
          kind: 'none',
          reason: '온보딩 자료에 관련 내용 없음',
          debug: debugOf(direct, hits),
        };

      const combined = await kb.search(`${prevUser.text} ${message}`, { limit: 4 });
      const merged = [...carried, ...without(combined.hits, carried)].slice(0, 4);
      const cover = coverage(kws, merged.map((h) => h.plain).join(' '));
      const grounded = carried.length > 0 || combined.hits.some(passes);
      if (!grounded || (cover !== null && cover < FOLLOWUP_COVERAGE)) {
        return {
          kind: 'none',
          reason: '온보딩 자료에 관련 내용 없음',
          debug: debugOf(combined, merged, { cover, kws }),
        };
      }
      hits = merged;
      followup = true;
    } else if (
      carried.length &&
      kws.length &&
      coverage(kws, carried.map((h) => h.plain).join(' ')) === 1
    ) {
      // 질문만으로도 찾았지만, 주제어가 모두 앞 답변의 근거 문단 안에 있다 → 같은 주제를 이어 묻는 것으로 보고 그 문단을 먼저 쓴다
      hits = [...carried, ...without(direct.hits, carried)].slice(0, 4);
      followup = true;
    }

    // 글자를 쓰기 전에 「근거를 찾았다」는 것부터 알린다 (화면의 진행 표시용)
    onEvent?.({
      type: 'found',
      count: hits.length,
      titles: hits.slice(0, 2).map((h) => label(h.chunk)),
    });
    const llm = await writeWithLlm(
      message,
      history,
      hits,
      onEvent ? (text) => onEvent({ type: 'delta', text }) : undefined,
    );
    if (llm === 'NO_ANSWER')
      return {
        kind: 'none',
        reason: '온보딩 자료에 관련 내용 없음',
        debug: debugOf(direct, hits, { llm: 'NO_ANSWER' }),
      };

    // 게이트웨이가 없으면 규정 원문을 그대로 보여 준다 (가장 가까운 문단 2개까지)
    const used = llm
      ? llm.used.map((i) => hits[i])
      : hits.filter((h, i) => i === 0 || (followup ? i < 2 : passes(h, i))).slice(0, 2);
    // HR 이 등록한 답만 근거면 그 답을 그대로 전한다. 그 밖에는 원문을 제목과 함께 인용한다
    const onlyHr = used.every((h) => h.chunk.file === HR_FILE);
    const text = llm
      ? llm.text
      : onlyHr
        ? used.map((h) => toPlainText(h.chunk)).join('\n\n')
        : `${followup ? '앞 질문과 이어지는 내용으로 보고 찾은 규정 원문입니다.' : '관련 규정 원문입니다.'}\n\n${used
            .map((h) => `【${label(h.chunk)}】\n${toPlainText(h.chunk)}`)
            .join('\n\n')}`;

    const conflict = used.map((h) => h.chunk.notes?.conflict).filter(Boolean);
    const pending = used.map((h) => h.chunk.notes?.pending_change).filter(Boolean);
    return {
      kind: 'answer',
      text,
      sources: used.map((h) => ({
        id: h.chunk.id,
        label: fileLabel(h.chunk),
        file: h.chunk.file,
        category: h.chunk.doc_title,
        section: h.chunk.section,
        lastModified: h.chunk.last_modified,
        // 화면의 「원문 보기」 팝업에 그대로 보여 줄 문단 원문
        title: label(h.chunk),
        text: toPlainText(h.chunk),
        note:
          [h.chunk.notes?.conflict, h.chunk.notes?.pending_change].filter(Boolean).join('\n') ||
          null,
      })),
      notice:
        [
          ...conflict.map((c) => `문서끼리 내용이 다릅니다 — ${c}`),
          ...pending.map((p) => `시행 예정 변경 — ${p}`),
        ].join('\n') || null,
      // 원문 인용일 때는 첫 문단이 어긋남 대상일 때만 HR 확인으로 넘긴다 (둘째 문단은 참고로 붙인 것)
      escalate: llm ? conflict.length > 0 : Boolean(used[0]?.chunk.notes?.conflict),
      mode: llm ? 'llm' : 'quote',
      followup,
      debug: debugOf(direct, hits),
    };
  }

  const debugOf = (res, hits, extra = {}) => ({
    search: res.mode,
    store: res.store,
    ...extra,
    hits: hits.map((h) => ({
      id: h.chunk.id,
      sim: h.sim === null ? null : Number(h.sim.toFixed(3)),
      bm25: Number(h.bm25.toFixed(1)),
    })),
  });

  return { answer };
}
