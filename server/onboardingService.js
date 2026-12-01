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

// ── 데이터팩 체크리스트(56항목)를 넣었을 때 — 설계: docs/jobs-design.md 8절 ──────────
// 항목에 담당(owner)이 있으면 「입사자가 직접 하거나 함께 하는 항목」만 입사자 화면과 진행률의 기준으로 삼는다.
// 예시 체크리스트(20항목)에는 담당이 없어 지금까지처럼 전체가 기준이다.
const SELF = '입사자';
/** 입사자가 담당이거나 함께 하는 항목인가 */
export const isSelfItem = (it) =>
  !it.owner || it.owner === SELF || String(it.co_owner ?? '').includes(SELF);
const addDays = (date, n) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
/**
 * 기준일 글자(D-7 · D+0 · D+89 · 확정+2일)를 날짜로 바꾼다. D = 입사일.
 * 「첫 주」처럼 날짜 하나로 정해지지 않는 글자는 null — 추측해서 채우지 않는다
 */
export function dueDateOf(rule, { startDate, confirmedAt }) {
  const d = String(rule ?? '').match(/^D\s*([+-])\s*(\d+)$/);
  if (d && startDate) return addDays(startDate, (d[1] === '-' ? -1 : 1) * Number(d[2]));
  const c = String(rule ?? '').match(/^확정\s*\+\s*(\d+)일$/);
  if (c && confirmedAt) return addDays(confirmedAt, Number(c[1]));
  return null;
}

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
 * @param {{ onEscalated?: (question) => Promise<void>, onAnswered?: (question) => Promise<void>, outbox?: object }} [hooks]
 *   미답변 질문이 생기거나 답이 등록될 때 부른다 (Overview 업무 항목과 맞추는 데 쓴다). 실패해도 온보딩 동작은 계속한다.
 *   outbox 는 리마인드 알림을 쌓는 곳(server/outbox.js)
 * 지금 입사자는 로그인이 없어 고정이다: ONBOARDING_HIRE_ID (기본 H-01. 데이터팩을 넣었으면 E-15 = 채다온)
 */
export function createOnboardingService(env = process.env, hooks = {}) {
  const db = createDb(env);
  const kb = createKb(env);
  const chat = createChat(env, kb);
  const currentHireId = env.ONBOARDING_HIRE_ID || CURRENT_HIRE_ID;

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
    // 진행률의 기준: 담당이 적힌 체크리스트면 입사자 항목만, 아니면 전체
    const selfItems = items.filter(isSelfItem);
    const total = selfItems.length;
    const list = hires.sort(bySort).map((h) => {
      const doneSet = doneBy.get(h.id) ?? new Set();
      const left = selfItems.filter((it) => !doneSet.has(it.id));
      const day = dayOf(h.start_date);
      const done = total - left.length;
      const rate = total ? done / total : 0;
      return {
        id: h.id,
        name: h.name,
        team: h.team,
        day,
        done,
        // 담당과 상관없이 전체 항목 기준 (HR · 리더 · 총무 항목 포함)
        all: { done: items.filter((it) => doneSet.has(it.id)).length, total: items.length },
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
    return { list, items, selfItems, total, hires, progress };
  }

  /** 입사자 한 명의 체크리스트 (전체 항목). 기한은 진행 기록에 있으면 그 값, 없으면 기준일로 계산한다 */
  function checklistOf(hireRow, items, progress, today = localDate()) {
    const mine = new Map(
      progress.filter((p) => p.hire_id === hireRow.id).map((p) => [p.item_id, p]),
    );
    return items.map((it) => {
      const p = mine.get(it.id);
      const done = Boolean(p?.done);
      const dueDate =
        p?.due_date ??
        dueDateOf(it.due_rule, {
          startDate: hireRow.start_date,
          confirmedAt: hireRow.confirmed_at,
        });
      return {
        id: it.id,
        label: it.label,
        done,
        phase: it.phase ?? null,
        owner: it.owner ?? null,
        coOwner: it.co_owner ?? null,
        dueRule: it.due_rule ?? null,
        dueDate,
        overdue: !done && !!dueDate && dueDate < today,
        self: isSelfItem(it),
        doneBy: p?.done_by ?? null,
      };
    });
  }

  /** HR 용: 입사자 한 명의 전체 체크리스트를 담당 · 단계로 걸러 본다 */
  async function hireChecklist(hireId, { owner, phase } = {}) {
    const { items, hires, progress } = await hiresWithProgress();
    const row = hires.find((h) => h.id === hireId);
    if (!row) throw new ApiError(404, 'not_found', `입사자가 없습니다: ${hireId}`);
    const all = checklistOf(row, items, progress);
    const list = all.filter(
      (c) =>
        (!owner || c.owner === owner || c.coOwner?.includes(owner)) &&
        (!phase || c.phase === phase),
    );
    return {
      hire: { id: row.id, name: row.name, team: row.team, startDate: row.start_date },
      items: list,
      progress: {
        self: {
          done: all.filter((c) => c.self && c.done).length,
          total: all.filter((c) => c.self).length,
        },
        all: { done: all.filter((c) => c.done).length, total: all.length },
      },
    };
  }

  /** 정기 실행용: 기한이 지난 미완료 항목을 입사자 · 담당별로 묶는다 */
  async function overdueByOwner(today = localDate()) {
    const { items, hires, progress } = await hiresWithProgress();
    const out = [];
    for (const row of hires) {
      const late = checklistOf(row, items, progress, today).filter((c) => c.overdue);
      for (const owner of [...new Set(late.map((c) => c.owner ?? SELF))])
        out.push({
          hireId: row.id,
          hireName: row.name,
          owner,
          items: late
            .filter((c) => (c.owner ?? SELF) === owner)
            .map((c) => ({ id: c.id, label: c.label, dueDate: c.dueDate })),
        });
    }
    return out;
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
  async function getState(hireId = currentHireId) {
    const [{ list, items, total, hires, progress }, questions, logs, info] = await Promise.all([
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
      // 입사자 화면의 체크리스트: 입사자가 직접 하거나 함께 하는 항목 (담당이 없는 예시 체크리스트는 전체)
      checklist: checklistOf(
        hires.find((h) => h.id === me.id),
        items,
        progress,
      )
        .filter((c) => c.self)
        .map(({ self: _self, ...c }) => c),
      checklistTotal: total,
      checklistAll: me.all,
      hires: list.map(({ doneIds, ...h }) => h),
      questions: qs,
      faq: buildFaq(
        logs.sort((a, b) => a.created_at.localeCompare(b.created_at)),
        qs,
      ),
    };
  }

  /** @param {{ role?: string, doneBy?: string }} [ctx] role 이 newhire 면 입사자 항목만 체크할 수 있다 */
  async function setCheck({ hireId = currentHireId, itemId, done, doneBy }, ctx = {}) {
    const items = await db.all(T.items);
    const item = items.find((it) => it.id === itemId);
    if (!item) throw new ApiError(404, 'not_found', `체크리스트 항목이 없습니다: ${itemId}`);
    if (ctx.role === 'newhire' && !isSelfItem(item))
      throw new ApiError(403, 'forbidden_role', `${item.owner} 담당 항목입니다`);
    const id = `${hireId}:${itemId}`;
    // 이미 있는 행의 다른 값(기한 등)을 지우지 않게 그 위에 덮어쓴다
    const prev = (await db.all(T.progress)).find((p) => p.id === id) ?? {};
    await db.put(T.progress, [
      {
        ...prev,
        id,
        hire_id: hireId,
        item_id: itemId,
        done: Boolean(done),
        updated_at: new Date().toISOString(),
        // 담당이 적힌 체크리스트(데이터팩)일 때만 처리한 사람을 남긴다 — 그 열은 SQL 7절을 실행해야 있다
        ...(item.owner && typeof doneBy === 'string' && doneBy.trim()
          ? { done_by: done ? doneBy.trim().slice(0, 40) : null }
          : {}),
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
  async function ask({ hireId = currentHireId, message, history, onEvent }) {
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
  /**
   * @param {{ onlyDelayed?: boolean, minGapHours?: number }} [opts] 정기 실행용:
   *   onlyDelayed 「독려 필요」인 입사자만 · minGapHours 그 시간 안에 리마인드한 입사자는 건너뜀
   */
  async function remind({ onlyDelayed = false, minGapHours = 0 } = {}) {
    const { list, total } = await hiresWithProgress();
    const since = Date.now() - minGapHours * 3600_000;
    const targets = list.filter(
      (h) =>
        h.done < total &&
        (!onlyDelayed || h.delayed) &&
        (!minGapHours || !h.remindedAt || Date.parse(h.remindedAt) < since),
    );
    if (!targets.length) return { count: 0, remindedAt: null, notifications: [] };
    const remindedAt = new Date().toISOString();
    const rows = (await db.all(T.hires)).filter((h) => targets.some((t) => t.id === h.id));
    await db.put(
      T.hires,
      rows.map((h) => ({ ...h, reminded_at: remindedAt })),
    );
    let notifications = [];
    if (hooks.outbox) {
      try {
        for (const t of targets)
          notifications.push(
            await hooks.outbox.enqueue({
              kind: 'onboarding.remind',
              recipient: t.name,
              title: '온보딩 체크리스트 리마인드',
              body: `남은 항목 ${total - t.done}개 (${t.done}/${total} 완료)`,
              sourceRef: `onboarding_hires:${t.id}`,
              path: '/onboarding',
            }),
          );
      } catch (e) {
        console.warn(`[onboarding] 알림을 쌓지 못했습니다: ${e.message}`);
      }
    }
    return { count: targets.length, remindedAt, names: targets.map((t) => t.name), notifications };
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

  return {
    getState,
    setCheck,
    hireChecklist,
    overdueByOwner,
    ask,
    answerQuestion,
    remind,
    summary,
  };
}
