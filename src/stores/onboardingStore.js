import { create } from 'zustand';
import { fetchJson } from '@/lib/api';

let seq = 0;
const uid = (p) => `${p}-${Date.now()}-${++seq}`;

/**
 * 온보딩 화면 간 공유 상태
 * - 입사자 화면(챗봇·체크리스트) ↔ HR 전용 화면(미답변 질문·진행률·FAQ)
 * - 실제 API 연동 시 mutation + 쿼리 무효화로 교체
 */
const post = (url, body) =>
  fetchJson(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body ?? {}),
  });

/**
 * 온보딩 화면 간 공유 상태 — 서버(/api/onboarding, DB)가 기준이고 여기는 화면용 사본이다
 * - 입사자 화면(챗봇·체크리스트) ↔ HR 전용 화면(미답변 질문·진행률·FAQ)
 * - 대화(messages)만 이 브라우저 세션에 둔다
 */
export const useOnboardingStore = create((set, get) => ({
  initialized: false,
  store: null,
  hire: null,
  messages: [],
  /** 질문 처리 중 진행 문구 (글자가 써지기 시작하면 null) */
  askStatus: null,
  checklist: [],
  questions: [],
  hires: [],
  checklistTotal: 0,
  faq: null,

  /** 서버 상태로 덮어쓴다 (대화는 유지) */
  hydrate: (data) => set({ ...data, initialized: true }),

  /** 서버에서 다시 읽는다 — 다른 화면에서 바뀐 내용 반영 */
  refresh: async () => {
    get().hydrate(await fetchJson('/api/onboarding'));
  },

  /** 체크 → 바로 반영하고 DB 에 저장. 실패하면 되돌린다 */
  toggleCheck: async (id) => {
    const done = !get().checklist.find((c) => c.id === id)?.done;
    const apply = (value) =>
      set((s) => ({
        checklist: s.checklist.map((c) => (c.id === id ? { ...c, done: value } : c)),
      }));
    apply(done);
    try {
      await post('/api/onboarding/checklist', { itemId: id, done });
    } catch (e) {
      apply(!done);
      throw e;
    }
  },

  /**
   * 입사자 질문 → 서버가 규정 색인(HR 등록 답 포함)에서 찾아 답한다.
   * 자료에 없거나 문서끼리 다르면 서버가 미답변 질문을 만들어 함께 돌려준다
   */
  ask: async (text) => {
    const history = get()
      .messages.filter((m) => m.from === 'user' || m.from === 'ai')
      .slice(-6)
      .map((m) => ({ from: m.from, text: m.text, chunkIds: m.chunkIds ?? [] }));
    set((s) => ({
      askStatus: '사내 규정에서 찾는 중…',
      messages: [...s.messages, { id: uid('u'), from: 'user', text }],
    }));

    // 글자가 만들어지는 대로 받아 말풍선에 이어 붙인다 (SSE: found → delta… → result)
    const draftId = uid('a');
    let res = null;
    try {
      const r = await fetch('/api/onboarding/ask', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ message: text, history, stream: true }),
      });
      if (!r.ok || !r.body) throw new Error(`${r.status}`);
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        let i;
        while ((i = buf.indexOf('\n\n')) >= 0) {
          const block = buf.slice(0, i);
          buf = buf.slice(i + 2);
          const event = block.match(/^event: (.+)$/m)?.[1];
          const data = JSON.parse(block.match(/^data: (.+)$/m)?.[1] ?? 'null');
          if (event === 'found') {
            set({ askStatus: `관련 규정 ${data.count}건을 찾았습니다. 답변을 정리하는 중…` });
          } else if (event === 'delta') {
            set((s) => ({
              askStatus: null,
              messages: s.messages.some((m) => m.id === draftId)
                ? s.messages.map((m) => (m.id === draftId ? { ...m, text: m.text + data.text } : m))
                : [...s.messages, { id: draftId, from: 'ai', text: data.text, streaming: true }],
            }));
          } else if (event === 'result') res = data;
          else if (event === 'error') throw new Error(data.error);
        }
      }
      if (!res) throw new Error('응답이 끝나지 않았습니다');
    } catch {
      set((s) => ({
        askStatus: null,
        messages: [...s.messages.filter((m) => m.id !== draftId), { id: uid('x'), from: 'error' }],
      }));
      return;
    }

    const added = [];
    if (res.kind === 'answer') {
      added.push({
        id: draftId,
        from: 'ai',
        text: res.text,
        source: res.sources.map((x) => x.label).join(' / '),
        chunkIds: res.sources.map((x) => x.id),
        sources: res.sources.map(({ id, label, title, text, note, lastModified }) => ({
          id,
          label,
          title,
          text,
          note,
          lastModified,
        })),
        notice: res.notice,
        mode: res.mode,
        origin: res.sources.every((x) => x.file === 'HR 등록 답변') ? 'hr' : 'kb',
      });
    }
    if (res.question) {
      added.push({
        id: uid('e'),
        from: 'escalated',
        questionId: res.question.id,
        reason: res.kind === 'answer' ? 'conflict' : 'none',
      });
    }
    // 쓰던 말풍선을 최종 답으로 바꾼다 (넘긴 질문이면 쓰던 글은 버린다)
    set((s) => ({
      askStatus: null,
      messages: [...s.messages.filter((m) => m.id !== draftId), ...added],
    }));
    // 넘긴 질문 · 질문 순위 등 HR 화면 수치를 서버 기준으로 맞춘다
    get()
      .refresh()
      .catch(() => {});
  },

  /** HR 공식 답변 등록 — scope 'all' 이면 서버가 규정 색인에 넣어 도우미가 바로 답한다 */
  registerAnswer: async (id, { answer, source, scope }) => {
    const res = await post(`/api/onboarding/questions/${encodeURIComponent(id)}/answer`, {
      answer,
      source,
      scope,
    });
    set((s) => ({ questions: s.questions.map((q) => (q.id === id ? res.question : q)) }));
    return res;
  },

  /** 미완료자 리마인드 기록 */
  remind: async () => {
    const res = await post('/api/onboarding/remind');
    if (res.remindedAt) {
      set((s) => ({
        hires: s.hires.map((h) =>
          h.done < s.checklistTotal ? { ...h, remindedAt: res.remindedAt } : h,
        ),
      }));
    }
    return res;
  },
}));

/**
 * 입사자별 진행률 — 현재 입사자(H-01)는 체크리스트 상태로 계산.
 * 새 배열을 반환하므로 selector로 쓰지 말고 컴포넌트에서 useMemo로 호출한다.
 */
export const computeHires = (hires, checklist, hireId) =>
  hires.map((h) => (h.id === hireId ? { ...h, done: checklist.filter((c) => c.done).length } : h));
