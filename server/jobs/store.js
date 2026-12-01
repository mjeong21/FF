// 백엔드 작업 · 알림 · 정기 실행 기록 · 이력서 본문 · 감사 기록의 저장소 (docs/supabase-onboarding.sql 6절).
// 화면 기록(server/missionService.js)과 따로 묶는다 — 이 테이블들이 아직 없어도 화면 저장은 Supabase 에 남는다.
import { recruiting } from '../data/missions/recruiting.js';
import { createStore } from '../db.js';

export const J = {
  jobs: 'hr_jobs',
  outbox: 'hr_outbox',
  cron: 'hr_cron_runs',
  resumeBodies: 'recruiting_resume_bodies',
  audit: 'hr_audit_log',
};

/** 예시 지원자 4명의 가린 이력서 본문 (가림 확인됨, 원문 없음). id 는 예시 이력서(RS-001…)와 같다 */
export function buildResumeBodySeed() {
  const at = new Date().toISOString();
  return recruiting.resumeBodies.map((b, i) => ({
    id: `RS-${String(i + 1).padStart(3, '0')}`,
    candidate_id: b.candidateId,
    job_id: recruiting.jobs[0].id,
    alias: b.alias,
    masked_text: b.maskedText,
    mask_report: {},
    mask_confirmed_at: at,
    mask_confirmed_role: 'seed',
    raw_text: null,
    pii_enc: null,
    raw_enc: null,
    enc_key_id: null,
    created_at: at,
    updated_at: at,
  }));
}

export const createJobsDb = (env = process.env) =>
  createStore(env, {
    name: 'jobs',
    tables: Object.values(J),
    seedWhenEmpty: J.resumeBodies,
    seed: () => ({ [J.resumeBodies]: buildResumeBodySeed() }),
  });
