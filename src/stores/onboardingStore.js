import { create } from 'zustand';

let seq = 0;
const uid = (p) => `${p}-${Date.now()}-${++seq}`;
const today = () => new Date().toISOString().slice(0, 10);
const normalize = (s) => s.replace(/\s+/g, '').replace(/[?？.!]/g, '');

/**
 * 온보딩 화면 간 공유 상태
 * - 입사자 화면(챗봇·체크리스트) ↔ HR 전용 화면(미답변 질문·진행률·FAQ)
 * - 실제 API 연동 시 mutation + 쿼리 무효화로 교체
 */
export const useOnboardingStore = create((set, get) => ({
  initialized: false,
  hire: null,
  knowledgeBase: [],
  messages: [],
  checklist: [],
  questions: [],
  hires: [],
  checklistTotal: 20,
  faq: null,

  init: (data) => {
    if (get().initialized) return;
    set({ ...structuredClone(data), initialized: true });
  },

  toggleCheck: (id) =>
    set((s) => ({
      checklist: s.checklist.map((c) => (c.id === id ? { ...c, done: !c.done } : c)),
    })),

  /** 입사자 질문 → 지식베이스 응답 또는 HR 전달 */
  ask: (text) => {
    const { knowledgeBase, questions, hire } = get();
    const userMsg = { id: uid('u'), from: 'user', text };
    const hit = knowledgeBase.find((k) => k.keywords.some((kw) => text.includes(kw)));

    if (hit) {
      set((s) => ({
        messages: [
          ...s.messages,
          userMsg,
          { id: uid('a'), from: 'ai', text: hit.answer, source: hit.source },
        ],
      }));
      return;
    }

    const dup = questions.find(
      (q) => q.status === 'pending' && normalize(q.text) === normalize(text),
    );
    const question = dup ?? {
      id: uid('Q'),
      text,
      asker: hire.name,
      askerMeta: `${hire.team} · 입사 ${hire.day}일차`,
      askedAt: today(),
      reason: '온보딩 자료에 관련 내용 없음',
      keywords: [],
      status: 'pending',
      aiDraft: null,
      suggestedSource: '',
    };
    set((s) => ({
      questions: dup ? s.questions : [question, ...s.questions],
      messages: [...s.messages, userMsg, { id: uid('e'), from: 'escalated', questionId: question.id }],
    }));
  },

  /** HR 공식 답변 등록 — scope 'all' 이면 도우미 지식베이스에 반영 */
  registerAnswer: (id, { answer, source, scope }) =>
    set((s) => {
      const q = s.questions.find((x) => x.id === id);
      const keywords = q.keywords?.length ? q.keywords : [q.text.replace(/[?？]/g, '').trim()];
      return {
        questions: s.questions.map((x) =>
          x.id === id
            ? { ...x, status: 'answered', answer, source, scope, answeredAt: today() }
            : x,
        ),
        knowledgeBase:
          scope === 'all'
            ? [...s.knowledgeBase, { id: uid('kb'), keywords, answer, source }]
            : s.knowledgeBase,
      };
    }),
}));

/**
 * 입사자별 진행률 — 현재 입사자(H-01)는 체크리스트 상태로 계산.
 * 새 배열을 반환하므로 selector로 쓰지 말고 컴포넌트에서 useMemo로 호출한다.
 */
export const computeHires = (hires, checklist, hireId) =>
  hires.map((h) =>
    h.id === hireId ? { ...h, done: checklist.filter((c) => c.done).length } : h,
  );
