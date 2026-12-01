import assert from 'node:assert/strict';
import { test } from 'node:test';
import { businessDaysBetween } from '../server/jobs/cron/tasks.js';
import { createCron, dueSlot, nextSlot, SCHEDULE } from '../server/jobs/schedule.js';
import { createJobsDb } from '../server/jobs/store.js';

const kst = (s) => new Date(`${s}+09:00`);
const daily = { name: 'x', at: '09:00', weekdays: true };

test('평일 09:00 일정: 그 시각 이후에만 그날 회차가 생긴다', () => {
  assert.equal(dueSlot(daily, kst('2026-12-01T08:59:00'))?.slot ?? null, null); // 화요일 아침, 전날 회차는 12시간 넘음
  assert.equal(dueSlot(daily, kst('2026-12-01T09:00:00')).slot, '2026-12-01T09:00+09:00');
  assert.equal(dueSlot(daily, kst('2026-12-01T15:30:00')).slot, '2026-12-01T09:00+09:00');
});

test('주말에는 돌지 않고, 오래 지난 회차는 뒤늦게 돌리지 않는다', () => {
  assert.equal(dueSlot(daily, kst('2026-12-05T10:00:00')), null); // 토요일 — 금요일 회차는 12시간 넘음
  assert.equal(dueSlot(daily, kst('2026-12-04T22:00:00')), null); // 금요일 밤 — 13시간 지남
  assert.equal(dueSlot(daily, kst('2026-12-04T20:00:00')).slot, '2026-12-04T09:00+09:00');
});

test('N분마다 도는 일정은 지금 구간이 회차다', () => {
  assert.equal(
    dueSlot({ name: 'y', every: 5 }, kst('2026-12-01T10:07:30')).slot,
    '2026-12-01T10:05+09:00',
  );
  assert.equal(
    nextSlot({ name: 'y', every: 5 }, kst('2026-12-01T10:07:30')),
    '2026-12-01T10:10+09:00',
  );
});

test('다음 회차는 주말을 건너뛴다', () => {
  assert.equal(nextSlot(daily, kst('2026-12-04T10:00:00')), '2026-12-07T09:00+09:00');
  assert.equal(
    nextSlot({ name: 'z', at: '06:00' }, kst('2026-12-04T10:00:00')),
    '2026-12-05T06:00+09:00',
  );
});

test('같은 회차는 한 번만 돈다 · 손으로 돌릴 때 같은 분은 409', async () => {
  let runs = 0;
  let clock = kst('2026-12-01T09:00:10');
  const cron = createCron({
    db: createJobsDb({}),
    tasks: { 'onboarding.remind': async () => ({ n: (runs += 1) }) },
    now: () => clock,
    log: { log() {}, warn() {} },
  });
  assert.equal((await cron.tick()).length, 1);
  clock = kst('2026-12-01T09:01:10');
  assert.equal((await cron.tick()).length, 0);
  assert.equal(runs, 1);
  assert.equal((await cron.runNow('onboarding.remind')).status, 'succeeded');
  await assert.rejects(cron.runNow('onboarding.remind'), { status: 409 });
  await assert.rejects(cron.runNow('없는.일정'), { status: 404 });
  const st = (await cron.status()).find((s) => s.name === 'onboarding.remind');
  assert.equal(st.lastRun.status, 'succeeded');
  assert.equal(runs, 2);
});

test('일이 실패하면 회차가 failed 로 남는다', async () => {
  const cron = createCron({
    db: createJobsDb({}),
    tasks: {
      'jobs.reap': async () => {
        throw new Error('boom');
      },
    },
    log: { log() {}, warn() {} },
  });
  const run = await cron.runNow('jobs.reap');
  assert.equal(run.status, 'failed');
  assert.equal(run.summary.error, 'boom');
});

test('일정 8개가 정의돼 있다', () => {
  assert.equal(SCHEDULE.length, 8);
});

test('영업일 수', () => {
  assert.equal(businessDaysBetween('2026-12-04', '2026-12-07'), 1); // 금 → 월
  assert.equal(businessDaysBetween('2026-11-30', '2026-12-04'), 4);
  assert.equal(businessDaysBetween('2026-12-01', '2026-12-01'), 0);
});
