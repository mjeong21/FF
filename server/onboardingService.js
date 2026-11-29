// 온보딩 화면의 업무 로직 — 입사자 화면(챗봇 · 체크리스트)과 HR 전용 화면(미답변 질문 · 진행률 · 자주 묻는 질문)이 같이 쓴다.
import { randomUUID } from 'node:crypto';
import { CURRENT_HIRE_ID, localDate } from './data/onboardingSeed.js';
import { createChat, HR_FILE } from './onboardingChat.js';
import { createDb, T } from './onboardingDb.js';
import { createKb } from './onboardingKb.js';
import { ApiError } from './overviewService.js';

const FAQ_DAYS = 30;
const FAQ_TOP = 5;
const DELAY_DAY = 5; // 입사 5일차 이후에도
const DELAY_RATE = 0.5; // 완료율이 절반 미만이면 「독려 필요」

const normalize = (s) => s.replace(/[\s?？.!,·]/g, '');
const newId = (p) => `${p}-${randomUUID().slice(0, 8)}`;
const dayOf = (startDate) =>
  Math.floor((new Date(localDate()) - new Date(startDate)) / 86_400_000) + 1;
const bySort = (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0);

/** DB 행 → 화면이 쓰는 질문 모양 */
const toQuestion = (r) => ({
  id: r.id,
  text: r.text,
  hireId: r.hire_id,
  asker: r.asker ?? '입사자',
  askerMeta: r.asker_meta ?? '',
  askedAt: r.asked_at,
  reason: r.reason ?? '',
  keywords: [],
  status: r.status,
  aiDraft: r.ai_draft ?? null,
  suggestedSource: r.suggested_source ?? '',
  answer: r.answer ?? undefined,
  source: r.source ?? undefined,
  scope: r.scope ?? undefined,
  answeredAt: r.answered_at ?? undefined,
});

/**
 * @param {{ onEscalated?: (question) => Promise<void>, onAnswered?: (question) => Promise<void> }} [hooks]
 *   미답변 질문이 생기거나 답이 등록될 때 부른다 (Overview 업무 항목과 맞추는 데 쓴다). 실패해도 온보딩 동작은 계속한다
 */
export function createOnboardingService(env = process.env, hooks = {}) {
  const db = createDb(env);
  const kb = createKb(env);
  const chat = createChat(env, kb);

  async function hiresWithProgress() {
    const [hires, items, progress] = await Promise.all([
      db.all(T.hires),
      db.all(T.items),
      db.all(T.progress),
    ]);
    items.sort(bySort);
    const doneBy = new Map();
    for (const p of progress) {
      if (!p.done) continue;
      if (!doneBy.has(p.hire_id)) doneBy.set(p.hire_id, new Set());
      doneBy.get(p.hire_id).add(p.item_id);
    }
    const total = items.length;
    const list = hires.sort(bySort).map((h) => {
      const doneSet = doneBy.get(h.id) ?? new Set();
      const left = items.filter((it) => !doneSet.has(it.id));
      const day = dayOf(h.start_date);
      const done = total - left.length;
      const rate = total ? done / total : 0;
      return {
        id: h.id,
        name: h.name,
        team: h.team,
        day,
        done,
        doneIds: [...doneSet],
        pending:
          left
            .slice(0, 2)
            .map((it) => it.label)
            .join(', ') + (left.length > 2 ? ` 외 ${left.length - 2}개` : ''),
        delayed:
          day >= DELAY_DAY && rate < DELAY_RATE
            ? `완료율 ${Math.round(rate * 100)}% (입사 ${day}일차)`
            : null,
        remindedAt: h.reminded_at ?? null,
      };
    });
    return { list, items, total };
  }

  /** 최근 30일 질문 기록 → 같은 근거 문단(답한 질문) 또는 같은 문장(넘긴 질문)끼리 묶어 순위를 낸다 */
  function buildFaq(logs, questions) {
    const since = Date.now() - FAQ_DAYS * 86_400_000;
    const recent = logs.filter((l) => new Date(l.created_at).getTime() >= since);
    const groups = new Map();
    for (const l of recent) {
      const answered = l.kind === 'answer' && l.chunk_id;
      const key = answered ? `c:${l.chunk_id}` : `q:${normalize(l.question)}`;
      if (!groups.has(key)) groups.set(key, { key, logs: [], answered });
      groups.get(key).logs.push(l);
    }
    const items = [...groups.values()]
      .sort(
        (a, b) =>
          b.logs.length - a.logs.length ||
          b.logs.at(-1).created_at.localeCompare(a.logs.at(-1).created_at),
      )
      .slice(0, FAQ_TOP)
      .map((g, i) => {
        // 대표 질문 = 그 묶음에서 가장 많이 나온 문장
        const counts = new Map();
        for (const l of g.logs) counts.set(l.question, (counts.get(l.question) ?? 0) + 1);
        const question = [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
        const last = g.logs.at(-1);
        const q = questions.find((x) => normalize(x.text) === normalize(question));
        const hrAnswered = q?.status === 'answered' && q.scope === 'all';
        const covered = g.answered ? !g.logs.some((l) => l.escalated) || hrAnswered : hrAnswered;
        const section = (last.source_label ?? '')
          .split(' · ')
          .pop()
          .replace(/^\d+\.\s*/, '');
        return {
          rank: i + 1,
          short:
            g.answered && section ? section.split(' › ').pop().slice(0, 12) : question.slice(0, 12),
          question,
          category: g.answered ? (last.category ?? '사내 규정') : '규정에 없는 질문',
          count: g.logs.length,
          source: g.answered
            ? last.source_label
            : hrAnswered
              ? `${HR_FILE}${q.source ? ` · ${q.source}` : ''}`
              : '가이드 미반영 (HR 전달 중)',
          covered,
          questionId: q?.id ?? null,
        };
      });
    const topCount = items.reduce((s, f) => s + f.count, 0);
    const escalated = recent.filter((l) => l.kind === 'none' || l.escalated).length;
    return {
      generatedAt: new Date().toISOString(),
      days: FAQ_DAYS,
      totalAnalyzed: recent.length,
      escalated,
      topShare: recent.length ? Math.round((topCount / recent.length) * 100) : 0,
      items,
    };
  }

  /** 화면 전체 상태 (입사자 화면 + HR 화면) */
  async function getState(hireId = CURRENT_HIRE_ID) {
    const [{ list, items, total }, questions, logs, info] = await Promise.all([
      hiresWithProgress(),
      db.all(T.questions),
      db.all(T.log),
      db.info(),
    ]);
    const me = list.find((h) => h.id === hireId) ?? list[0];
    if (!me) throw new Error('입사자 데이터가 없습니다');
    const [team, position] = me.team.split(' · ');
    const qs = questions
      .sort((a, b) =>
        a.status === b.status
          ? b.created_at.localeCompare(a.created_at)
          : a.status === 'pending'
            ? -1
            : 1,
      )
      .map(toQuestion);
    return {
      store: info.store,
      storeReason: info.reason ?? null,
      hire: { id: me.id, name: me.name, team, position: position ?? '', day: me.day },
      checklist: items.map((it) => ({
        id: it.id,
        label: it.label,
        done: me.doneIds.includes(it.id),
      })),
      checklistTotal: total,
      hires: list.map(({ doneIds, ...h }) => h),
      questions: qs,
      faq: buildFaq(
        logs.sort((a, b) => a.created_at.localeCompare(b.created_at)),
        qs,
      ),
    };
  }

  async function setCheck({ hireId = CURRENT_HIRE_ID, itemId, done }) {
    const items = await db.all(T.items);
    if (!items.some((it) => it.id === itemId))
      throw new ApiError(404, 'not_found', `체크리스트 항목이 없습니다: ${itemId}`);
    await db.put(T.progress, [
      {
        id: `${hireId}:${itemId}`,
        hire_id: hireId,
        item_id: itemId,
        done: Boolean(done),
        updated_at: new Date().toISOString(),
      },
    ]);
    return { ok: true };
  }

  /** 같은 질문이 대기 중이면 그것을 돌려주고, 아니면 새 미답변 질문을 만든다 */
  async function escalate({ hireId, text, reason, aiDraft = null, suggestedSource = '' }) {
    const rows = await db.all(T.questions);
    const dup = rows.find((q) => q.status === 'pending' && normalize(q.text) === normalize(text));
    if (dup) return toQuestion(dup);
    const { list } = await hiresWithProgress();
    const hire = list.find((h) => h.id === hireId);
    const row = {
      id: newId('Q'),
      text,
      hire_id: hireId,
      asker: hire?.name ?? '입사자',
      asker_meta: hire ? `${hire.team.split(' · ')[0]} · 입사 ${hire.day}일차` : '',
      asked_at: localDate(),
      reason,
      status: 'pending',
      ai_draft: aiDraft,
      suggested_source: suggestedSource,
      answer: null,
      source: null,
      scope: null,
      answered_at: null,
      created_at: new Date().toISOString(),
    };
    await db.put(T.questions, [row]);
    const question = toQuestion(row);
    await hooks
      .onEscalated?.(question)
      .catch((e) => console.warn(`[onboarding] 업무 항목 등록 실패: ${e.message}`));
    return question;
  }

  /** 입사자 질문 → 답변. 답하지 못했거나 문서끼리 다르면 미답변 질문으로 넘기고, 모든 질문을 기록한다 */
  async function ask({ hireId = CURRENT_HIRE_ID, message, history, onEvent }) {
    const r = await chat.answer({ message, history, onEvent });
    let question = null;
    if (r.kind === 'none') {
      question = await escalate({
        hireId,
        text: message,
        reason: r.reason ?? '온보딩 자료에 관련 내용 없음',
      });
    } else if (r.escalate) {
      question = await escalate({
        hireId,
        text: message,
        reason: '문서끼리 내용이 다름 — HR 확인 필요',
        aiDraft: {
          basis: r.sources.map((s) => s.label).join(' / '),
          text: `${r.text}${r.notice ? `\n\n${r.notice}` : ''}`,
        },
        suggestedSource: r.sources[0]?.label ?? '',
      });
    }
    const first = r.kind === 'answer' ? r.sources[0] : null;
    try {
      await db.put(T.log, [
        {
          id: newId('L'),
          hire_id: hireId,
          question: message,
          kind: r.kind,
          mode: r.mode ?? null,
          chunk_id: first?.id ?? null,
          category: first?.category ?? null,
          source_label: first?.label ?? null,
          escalated: Boolean(question),
          question_id: question?.id ?? null,
          created_at: new Date().toISOString(),
        },
      ]);
    } catch (e) {
      console.warn(`[onboarding] 질문 기록 실패: ${e.message}`);
    }
    return { ...r, question };
  }

  /** HR 공식 답변 등록. 반영 범위가 전체면 규정 색인에 넣어 도우미가 다음부터 바로 답하게 한다 */
  async function answerQuestion(id, { answer, source = '', scope = 'all' }) {
    const row = (await db.all(T.questions)).find((q) => q.id === id);
    if (!row) throw new ApiError(404, 'not_found', `질문이 없습니다: ${id}`);
    const text = String(answer ?? '').trim();
    if (text.length < 10)
      throw new ApiError(400, 'invalid_input', '입력값을 확인하세요', {
        answer: '답변을 10자 이상 입력하세요',
      });
    if (!['all', 'single'].includes(scope))
      throw new ApiError(400, 'invalid_input', '입력값을 확인하세요', { scope: 'all | single' });
    const next = {
      ...row,
      status: 'answered',
      answer: text,
      source: String(source).trim(),
      scope,
      answered_at: localDate(),
    };
    await db.put(T.questions, [next]);

    let indexed = null;
    if (scope === 'all') {
      indexed = await kb.addChunk({
        id: `hr/${id}`,
        file: HR_FILE,
        doc_title: HR_FILE,
        section: row.text,
        content: `${HR_FILE} › ${row.text}\n\n${text}`,
        content_hash: randomUUID().replace(/-/g, ''),
        last_modified: next.answered_at,
        notes: { hr_source: next.source || null, question_id: id },
      });
    }
    await hooks
      .onAnswered?.(toQuestion(next))
      .catch((e) => console.warn(`[onboarding] 업무 항목 완료 처리 실패: ${e.message}`));
    return { question: toQuestion(next), indexed };
  }

  /** 체크리스트를 다 끝내지 못한 입사자를 리마인드 대상으로 기록한다 (메신저 발송은 아직 연동하지 않았다) */
  async function remind() {
    const { list, total } = await hiresWithProgress();
    const targets = list.filter((h) => h.done < total);
    if (!targets.length) return { count: 0, remindedAt: null };
    const remindedAt = new Date().toISOString();
    const rows = (await db.all(T.hires)).filter((h) => targets.some((t) => t.id === h.id));
    await db.put(
      T.hires,
      rows.map((h) => ({ ...h, reminded_at: remindedAt })),
    );
    return { count: targets.length, remindedAt, names: targets.map((t) => t.name) };
  }

  /** Overview 의 온보딩 카드에 쓰는 요약 */
  async function summary() {
    const { list, total } = await hiresWithProgress();
    const done = list.reduce((s, h) => s + h.done, 0);
    return {
      hires: list.length,
      avgRate: list.length && total ? Math.round((done / (list.length * total)) * 100) : 0,
    };
  }

  return { getState, setCheck, ask, answerQuestion, remind, summary };
}
