// 정기 실행이 하는 일. 일정은 ../schedule.js 의 SCHEDULE. 설계: docs/jobs-design.md 3-3
// 여기서는 알림을 쌓고 작업을 등록하기만 한다 (AI 호출은 작업이, 발송은 outbox.dispatch 가 한다).
// 알림 본문에는 요지와 화면 주소만 쓴다 — 평가 · 면담 내용은 넣지 않는다.

const KST = 9 * 3600_000;
/** 한국 시간 기준 오늘 (YYYY-MM-DD) */
export const kstToday = (now = new Date()) =>
  new Date(now.getTime() + KST).toISOString().slice(0, 10);

/** from 다음 날부터 to 까지의 평일 수 (둘 다 YYYY-MM-DD) */
export function businessDaysBetween(from, to) {
  let n = 0;
  const d = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  while (d < end) {
    d.setUTCDate(d.getUTCDate() + 1);
    const dow = d.getUTCDay();
    if (dow !== 0 && dow !== 6) n += 1;
  }
  return n;
}

const STALE_BUSINESS_DAYS = 3;

export function createCronTasks({
  missions,
  onboarding,
  overview,
  queue,
  outbox,
  audit,
  now = () => new Date(),
}) {
  return {
    'outbox.dispatch': async () => ({ sent: await outbox.dispatch() }),

    'jobs.reap': async () => ({ requeued: await queue.reap() }),

    'one-on-one.sync': async () => {
      const r = await missions.resync({ requestedBy: 'cron:one-on-one.sync' });
      return { job: r.job?.id ?? null, simulated: Boolean(r.simulated) };
    },

    /** «독려 필요»(입사 5일차 이후 완료율 50% 미만)이고 24시간 안에 리마인드가 없던 입사자 */
    'onboarding.remind': async () => {
      const r = await onboarding.remind({ onlyDelayed: true, minGapHours: 24 });
      return { reminded: r.count, notifications: r.notifications.filter((n) => n.created).length };
    },

    /** 기한이 지난 온보딩 항목 → 담당(입사자 · 인사 · 리더 · 총무 · 버디)별로 묶어 한 건씩 (하루 한 번) */
    'onboarding.due': async () => {
      const groups = await onboarding.overdueByOwner(kstToday(now()));
      let notified = 0;
      for (const g of groups) {
        const recipient =
          g.owner === '입사자' ? g.hireName : `${g.owner} 담당 (${g.hireName} 온보딩)`;
        const sent = await outbox.enqueueAll([recipient], {
          kind: 'onboarding.due',
          title: `온보딩 기한 지난 항목 ${g.items.length}건 · ${g.hireName}`,
          body: g.items
            .slice(0, 5)
            .map((i) => `${i.id} ${i.label} (기한 ${i.dueDate})`)
            .join('\n'),
          sourceRef: `onboarding_hires:${g.hireId}:${g.owner}`,
          path: '/onboarding/progress',
        });
        notified += sent.filter((n) => n.created).length;
      }
      return { groups: groups.length, notified };
    },

    /** 수습 종료 14일 · 7일 전인데 평가 응답이 덜 모인 대상자 → 평가자 알림 (기준일마다 한 번) */
    'probation.deadline': async () => {
      const today = kstToday(now());
      let notified = 0;
      let items = 0;
      for (const t of await missions.probationDeadlines(today)) {
        const mark = t.daysLeft <= 7 ? 'd7' : t.daysLeft <= 14 ? 'd14' : null;
        if (!mark || t.daysLeft < 0) continue;
        const sourceRef = `probation_targets:${t.id}`;
        const sent = await outbox.enqueueAll(t.evaluators, {
          kind: `probation.deadline.${mark}`,
          title: `수습 평가 응답 요청 · ${t.position} (${t.team})`,
          body: `수습 종료 ${t.daysLeft}일 전입니다. 응답 ${t.responses.done}/${t.responses.total}건.`,
          sourceRef,
          path: '/probation',
          once: true,
        });
        notified += sent.filter((n) => n.created).length;
        const made = await overview.ensureLinked({
          sourceRef,
          mission: 'probation',
          subject: `${t.name} · ${t.position} (수습 3개월)`,
          detail: `평가 응답 ${t.responses.done}/${t.responses.total}건 · 수습 종료 ${t.daysLeft}일 전`,
          aiStatus: '응답 수집 중',
          decisionLabel: '평가 응답 독려 필요',
          actionLabel: '확인하기',
          path: '/probation',
          dueDate: t.endDate,
        });
        if (made.created) items += 1;
      }
      return { notified, workItems: items };
    },

    /** 리더 판단 대기로 3영업일 넘게 머문 지원자 → 리더 알림 (하루 한 번) */
    'recruiting.stale': async () => {
      const today = kstToday(now());
      const moved = await audit.list({ action: 'candidate.status' });
      let notified = 0;
      for (const c of await missions.candidatesWaitingLeader()) {
        const ref = `recruiting_candidates:${c.id}`;
        // 단계가 언제 바뀌었는지는 감사 기록에서만 알 수 있다. 기록이 없는 예시 지원자는 건너뛴다
        const at = moved.find(
          (a) => a.resourceRef === ref && a.detail?.to === 'LEADER_APPROVAL',
        )?.at;
        if (!at || businessDaysBetween(kstToday(new Date(at)), today) <= STALE_BUSINESS_DAYS)
          continue;
        const sent = await outbox.enqueueAll([c.leaderName ?? '현업 리더'], {
          kind: 'recruiting.stale',
          title: `서류 검토 판단 요청 · ${c.jobTitle}`,
          body: `리더 판단 대기 ${businessDaysBetween(kstToday(new Date(at)), today)}영업일째입니다.`,
          sourceRef: ref,
          path: '/recruiting',
        });
        notified += sent.filter((n) => n.created).length;
      }
      return { notified };
    },

    /** 기한이 지났는데 끝나지 않은 후속 조치 → 담당 리더 알림 (하루 한 번) */
    'one-on-one.overdue': async () => {
      const today = kstToday(now());
      let notified = 0;
      for (const a of await missions.overdueActions(today)) {
        const sent = await outbox.enqueueAll([a.owner], {
          kind: 'one-on-one.overdue',
          title: `후속 조치 기한 지남 · ${a.title}`,
          body: `기한 ${a.due}`,
          sourceRef: `one_on_one_actions:${a.id}`,
          path: '/one-on-one',
        });
        notified += sent.filter((n) => n.created).length;
      }
      return { notified };
    },
  };
}
