// 감사 기록 (hr_audit_log) — 누가 어떤 역할로 무엇을 했는지. 설계: docs/jobs-design.md 7절
// 역할은 요청 헤더(x-hr-role)에서 온 값이라 로그인 없이 누구나 바꿀 수 있다. 보안 기록이 아니라 운영 기록이다.
import { randomUUID } from 'node:crypto';
import { J } from './jobs/store.js';

export function createAudit(db) {
  /** 기록에 실패해도 원래 동작은 막지 않는다 */
  async function record({ resourceRef, action, role = null, detail = null }) {
    try {
      await db.put(J.audit, [
        {
          id: `au-${randomUUID().slice(0, 12)}`,
          resource_ref: resourceRef,
          action,
          role,
          detail,
          at: new Date().toISOString(),
        },
      ]);
    } catch (e) {
      console.warn(`[audit] 기록하지 못했습니다 (${action} ${resourceRef}): ${e.message}`);
    }
  }

  /** 최근 것부터 */
  async function list({ resourceRef, action } = {}) {
    return (await db.all(J.audit, 'select=*&order=at.desc&limit=1000'))
      .filter(
        (r) => (!resourceRef || r.resource_ref === resourceRef) && (!action || r.action === action),
      )
      .sort((a, b) => String(b.at).localeCompare(String(a.at)))
      .map((r) => ({
        id: r.id,
        resourceRef: r.resource_ref,
        action: r.action,
        role: r.role ?? null,
        detail: r.detail ?? null,
        at: r.at,
      }));
  }

  return { record, list };
}
