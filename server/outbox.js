// 사람에게 보낼 알림 (hr_outbox). 설계: docs/jobs-design.md 5절
// 쓰기 API 와 정기 실행은 알림을 쌓기만 하고, 보내는 일은 dispatch() 가 어댑터를 불러 한다.
// 지금 어댑터는 log 하나다 — 실제 메신저 계정에 접근할 수 없어 보내지 않고 기록만 남긴다.
import { createHash } from 'node:crypto';
import { J } from './jobs/store.js';

const APP_URL = 'http://localhost:19070';
const kstDate = (d = new Date()) => new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 10);

const ADAPTERS = {
  /** 보내지 않고 기록만 한다 */
  log: async (n) => console.log(`[outbox] (기록만) ${n.kind} → ${n.recipient}: ${n.title}`),
};

const toNote = (r) => ({
  id: r.id,
  kind: r.kind,
  recipient: r.recipient,
  title: r.title,
  body: r.body,
  sourceRef: r.source_ref ?? null,
  status: r.status,
  channel: r.channel ?? null,
  createdAt: r.created_at,
  sentAt: r.sent_at ?? null,
});

export function createOutbox(db, env = process.env) {
  const channel = ADAPTERS[env.OUTBOX_CHANNEL] ? env.OUTBOX_CHANNEL : 'log';
  let onEnqueued = null;

  /**
   * 알림 한 건을 쌓는다. 같은 종류 · 같은 근거 · 같은 사람에게는 하루에 한 번만 쌓인다.
   * @param {{ kind: string, recipient: string, title: string, body?: string, sourceRef?: string, path?: string }} n
   *   body 에는 요지만 쓴다 (평가 · 면담 내용을 넣지 않는다). path 를 주면 화면 주소를 덧붙인다.
   *   once: true 면 날짜와 상관없이 한 번만 쌓는다 (기준일 알림)
   * @returns {Promise<{ id, recipient, status, channel, created }>}
   */
  async function enqueue({
    kind,
    recipient,
    title,
    body = '',
    sourceRef = null,
    path = null,
    once = false,
  }) {
    const dedupe = `${kind}:${sourceRef ?? '-'}:${recipient}:${once ? 'once' : kstDate()}`;
    const id = `nt-${createHash('sha1').update(dedupe).digest('hex').slice(0, 12)}`;
    const row = {
      id,
      kind,
      recipient: String(recipient).slice(0, 100),
      title: String(title).slice(0, 200),
      body: [String(body).slice(0, 1000), path ? `${APP_URL}${path}` : null]
        .filter(Boolean)
        .join('\n'),
      source_ref: sourceRef,
      status: 'pending',
      channel: null,
      dedupe_key: dedupe,
      error: null,
      created_at: new Date().toISOString(),
      sent_at: null,
    };
    const put = await db.putNew(J.outbox, row);
    if (put) onEnqueued?.();
    const now = put ?? (await db.all(J.outbox, `select=*&id=eq.${id}`)).find((r) => r.id === id);
    return {
      id,
      recipient: row.recipient,
      status: now?.status ?? 'pending',
      channel: now?.channel ?? null,
      created: Boolean(put),
    };
  }

  /** 여러 명에게 같은 알림을 쌓는다. 하나가 실패해도 나머지는 계속한다 */
  async function enqueueAll(recipients, note) {
    const out = [];
    for (const recipient of [...new Set(recipients.filter(Boolean))]) {
      try {
        out.push(await enqueue({ ...note, recipient }));
      } catch (e) {
        console.warn(`[outbox] 알림을 쌓지 못했습니다 (${note.kind} → ${recipient}): ${e.message}`);
      }
    }
    return out;
  }

  /** 쌓인 알림을 보낸다. 보낸 수 */
  async function dispatch() {
    const pending = (
      await db.all(J.outbox, 'select=*&status=eq.pending&order=created_at.asc&limit=100')
    ).filter((r) => r.status === 'pending');
    let sent = 0;
    for (const r of pending) {
      try {
        await ADAPTERS[channel](toNote(r));
        if (
          await db.claim(
            J.outbox,
            r.id,
            { status: 'pending' },
            { status: 'sent', channel, sent_at: new Date().toISOString() },
          )
        )
          sent += 1;
      } catch (e) {
        await db.claim(
          J.outbox,
          r.id,
          { status: 'pending' },
          { status: 'failed', channel, error: String(e.message).slice(0, 300) },
        );
      }
    }
    return sent;
  }

  async function list({ sourceRef, status, kind } = {}) {
    return (await db.all(J.outbox, 'select=*&order=created_at.desc&limit=200'))
      .filter(
        (r) =>
          (!sourceRef || r.source_ref === sourceRef) &&
          (!status || r.status === status) &&
          (!kind || r.kind === kind),
      )
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .slice(0, 50)
      .map(toNote);
  }

  return {
    channel,
    enqueue,
    enqueueAll,
    dispatch,
    list,
    setOnEnqueued: (fn) => void (onEnqueued = fn),
  };
}
