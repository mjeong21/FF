// 부품을 조립해 메모리 저장소로 돌려 보는 테스트 (Supabase · LiteLLM 없이). LLM 은 가짜로 바꿔 끼운다.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { test } from 'node:test';
import { createServices } from '../server/compose.js';
import { DEFAULT_DATAPACK_DIR } from '../server/data/onboardingDatapack.js';
import { createCronTasks } from '../server/jobs/cron/tasks.js';
import { J } from '../server/jobs/store.js';
import { checkRole } from '../server/roles.js';

const KEY = '0123456789abcdef'.repeat(4);
const RESUME = `이름: 홍길동
연락처: 010-1234-5678
이메일: gildong.hong@example.com
주민등록번호: 900101-1234567
주소: 서울특별시 강남구 테헤란로 123
희망 연봉: 6,500만원

[경력]
2020.03 – 현재  가나다소프트 · 프로덕트 디자이너
- B2B SaaS 관리자 콘솔 디자인 시스템을 처음부터 구축하고 5년간 운영
- 홍길동은 개발 리드, PM과 주간 스펙 리뷰를 주관`;

/** 정해 둔 답을 내는 가짜 LLM. reply 는 JSON 이 될 값을 돌려준다 */
const fakeLlm = (reply) => ({
  calls: [],
  async completeJson({ validate, ...ask }) {
    this.calls.push(ask);
    return { data: validate(await reply(ask)), model: 'fake' };
  },
});
const make = (reply, extra = {}) => {
  const llm = fakeLlm(reply);
  const services = createServices(
    { AES_256_ENCRYPTION_KEY: KEY, ...extra.env },
    { worker: true, llm, source: extra.source },
  );
  return { ...services, llm };
};
const silence = (fn) => async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'warn', () => {});
  await fn(t);
};

test(
  '기존 응답 모양이 그대로다 (화면이 읽는 필드)',
  silence(async () => {
    const { missions } = make(() => ({}));
    const r = await missions.addResumes({ files: ['Resume_테스트.pdf'] });
    assert.equal(r.added, 1);
    assert.equal(r.resumes.at(-1), 'Resume_테스트.pdf');
    assert.deepEqual(r.candidates, []); // 이름만 보내면 지원자를 만들지 않는다
    const a = await missions.analyzeCandidates();
    assert.ok(Array.isArray(a.candidates) && typeof a.analyzed === 'number');
    const p = await missions.regenerateCriteria('P-202');
    assert.equal(p.id, 'P-202');
    assert.equal(p.criteria.confirmed, false);
    assert.ok(p.job.id);
    const s = await missions.resync();
    assert.equal(typeof s.sync.count, 'number');
  }),
);

test(
  '이력서 본문: 저장된 어느 열에도 개인정보 평문이 없다',
  silence(async () => {
    const { missions, jobsDb } = make(() => ({}));
    const r = await missions.addResumes({
      jobId: 'JD-PD-03',
      files: [{ name: 'Resume_홍길동.pdf', text: RESUME }],
    });
    const { id, candidateId } = r.masked[0];
    assert.equal(r.resumes.at(-1), '지원자-PD-03-005.pdf'); // 파일 이름의 이름도 번호로
    assert.equal(r.candidates[0].status, 'HR_REVIEW');
    assert.deepEqual(r.candidates[0].analysis, {
      generatedAt: null,
      requirements: [],
      questions: [],
    });

    const secrets = ['010-1234-5678', 'gildong.hong@example.com', '900101-1234567', '테헤란로'];
    const stored = async () =>
      JSON.stringify((await jobsDb.all(J.resumeBodies)).find((b) => b.id === id));
    for (const s of secrets) assert.ok(!(await stored()).includes(s), `확인 전 평문: ${s}`);

    // 가림 확인 전에는 분석하지 않는다
    assert.deepEqual((await missions.analyzeCandidates({ candidateIds: [candidateId] })).skipped, [
      { id: candidateId, reason: 'mask_unconfirmed' },
    ]);

    // HR 이 회사 이름을 업종으로 고치고, 놓친 값으로 짚어 확인한다
    const view = await missions.getResume(id);
    await assert.rejects(
      missions.updateMaskedText(id, { maskedText: `${view.maskedText}\n문의 010-9999-8888` }),
      { status: 400 },
    );
    await missions.updateMaskedText(id, {
      maskedText: view.maskedText.replace('가나다소프트', 'B2B SaaS 기업'),
    });
    const confirmed = await missions.confirmMask(
      id,
      { extraPii: ['가나다소프트'] },
      { role: 'hr' },
    );
    assert.ok(confirmed.maskConfirmedAt);
    for (const s of [...secrets, '가나다소프트'])
      assert.ok(!(await stored()).includes(s), `확인 후 평문: ${s}`);

    // 원문은 복호화해야만 나온다
    const original = await missions.getOriginal(id, { role: 'hr' });
    assert.equal(original.text, RESUME);
    assert.deepEqual(original.pii.map((p) => p.kind).sort(), [
      'address',
      'email',
      'manual',
      'phone',
      'rrn',
    ]);
  }),
);

test(
  '암호화 키가 없으면 본문 저장을 거절한다 (이름만 등록은 된다)',
  silence(async () => {
    const llm = fakeLlm(() => ({}));
    const { missions } = createServices({}, { worker: true, llm });
    await assert.rejects(missions.addResumes({ files: [{ name: 'a.pdf', text: RESUME }] }), {
      status: 503,
      code: 'encryption_unavailable',
    });
    assert.equal((await missions.addResumes({ files: ['a.pdf'] })).added, 1);
    assert.equal((await missions.getRecruiting()).candidates.length, 4);
  }),
);

test(
  '채용 분석: 가린 본문만 AI 에 가고, 초안만 쓰고 검토 단계는 그대로다',
  silence(async () => {
    const { missions, runner, queue, llm } = make(() => ({
      headline: '경력 6년 · B2B SaaS',
      requirements: [
        {
          index: 1,
          result: 'met',
          quote: 'ERP 솔루션 디자인 시스템 2.0 리딩',
          evidence: '디자인 시스템 리딩',
        },
        {
          index: 2,
          result: 'met',
          quote: '이력서에 없는 지어낸 구절입니다',
          evidence: '지어낸 근거',
        },
        { index: 3, result: 'unmet', quote: '', evidence: '' },
      ],
      questions: ['질문 하나'],
    }));
    const before = (await missions.getRecruiting()).candidates.find((c) => c.id === 'C-1042');
    const r = await missions.analyzeCandidates();
    assert.deepEqual(r.jobs.map((j) => j.targetRef).sort(), [
      'recruiting_candidates:C-1042',
      'recruiting_candidates:C-1044',
    ]);
    assert.equal(r.analyzed, 2);
    await runner.tick();
    const prompt = llm.calls[0].user;
    assert.ok(
      prompt.includes('지원자-PD-03-00') &&
        !prompt.includes('김도현') &&
        !prompt.includes('최우성'),
    );
    const after = (await missions.getRecruiting()).candidates.find((c) => c.id === 'C-1042');
    assert.equal(after.status, before.status);
    assert.equal(after.hrNote, before.hrNote);
    assert.deepEqual(
      after.analysis.requirements.map((x) => x.result),
      ['met', 'check', 'unmet'],
    ); // 근거 없는 충족은 내린다
    assert.equal(after.score, 33);
    assert.equal((await queue.list({ status: 'succeeded' })).length, 2);
  }),
);

test(
  'AI 답이 모양에 맞지 않으면 기록을 건드리지 않고 실패로 남는다',
  silence(async () => {
    const { missions, runner, queue } = make(() => ({ items: [{ title: '하나뿐' }] }));
    const before = (await missions.getProbation()).targets.find((t) => t.id === 'P-202').criteria
      .items;
    const { job } = await missions.regenerateCriteria('P-202');
    await runner.tick();
    assert.equal((await queue.get(job.id)).status, 'queued'); // 재시도 대기
    assert.match((await queue.get(job.id)).error, /항목 수/);
    assert.deepEqual(
      (await missions.getProbation()).targets.find((t) => t.id === 'P-202').criteria.items,
      before,
    );
  }),
);

test(
  '수습 질문 초안: 이름 없이 묻고, 확정은 하지 않는다 · 확정된 뒤 온 초안은 버린다',
  silence(async () => {
    const items = [
      { title: '직무 · 요구사항', question: '요구사항을 명확히 정의했는가?' },
      { title: '협업 · 정렬', question: '변경을 사전에 공유했는가?' },
    ];
    const { missions, runner, queue, llm } = make(() => ({ items }));
    const { job } = await missions.regenerateCriteria('P-202');
    await runner.tick();
    assert.ok(!llm.calls[0].user.includes('강지혜'));
    const t = (await missions.getProbation()).targets.find((x) => x.id === 'P-202');
    assert.deepEqual(t.criteria.items, items);
    assert.equal(t.criteria.confirmed, false);
    assert.equal((await queue.get(job.id)).status, 'succeeded');

    const again = await missions.regenerateCriteria('P-202');
    const c = await missions.confirmCriteria('P-202', { items });
    assert.deepEqual(
      c.notifications.map((n) => n.recipient),
      ['이강민 리드', '동료 2인'],
    );
    await runner.tick();
    assert.equal((await queue.get(again.job.id)).status, 'failed'); // 확정된 기준을 덮어쓰지 않는다
    assert.equal((await queue.get(again.job.id)).attempts, 1);
  }),
);

test(
  '알림: 쌓고, 하루에 한 번만, 보내면 sent 가 된다',
  silence(async () => {
    const { missions, outbox } = make(() => ({}));
    const a = await missions.createAction({
      title: '테스트 후속 조치',
      owner: '최현수 리드',
      due: '2026-12-10',
    });
    assert.equal(a.notifications[0].recipient, '최현수 리드');
    const first = await outbox.enqueue({ kind: 'k', recipient: 'r', title: 't', sourceRef: 's' });
    const second = await outbox.enqueue({ kind: 'k', recipient: 'r', title: 't', sourceRef: 's' });
    assert.equal(first.created, true);
    assert.equal(second.created, false);
    assert.equal(await outbox.dispatch(), 2);
    assert.equal(await outbox.dispatch(), 0);
    assert.ok((await outbox.list()).every((n) => n.status === 'sent' && n.channel === 'log'));
  }),
);

test('역할 확인: 헤더가 없으면 통과, 틀리면 403, 강제하면 헤더가 필요하다', () => {
  const req = (method, role) => ({ method, headers: role ? { 'x-hr-role': role } : {} });
  const decision = '/api/probation/targets/P-201/decision';
  assert.deepEqual(checkRole(req('POST'), decision, {}), { role: null, checked: true });
  assert.deepEqual(checkRole(req('POST', 'leader'), decision, {}), {
    role: 'leader',
    checked: true,
  });
  assert.throws(() => checkRole(req('POST', 'hr'), decision, {}), {
    status: 403,
    code: 'forbidden_role',
  });
  assert.throws(() => checkRole(req('POST'), decision, { HR_ROLE_ENFORCE: 'true' }), {
    status: 403,
  });
  // 원문 보기는 강제하지 않아도 헤더가 필요하다
  assert.throws(() => checkRole(req('GET'), '/api/recruiting/resumes/RS-1/original', {}), {
    status: 403,
  });
  assert.equal(checkRole(req('GET', 'hr'), '/api/recruiting/resumes/RS-1/original', {}).role, 'hr');
  // 조회에는 규칙이 없다
  assert.equal(checkRole(req('GET', 'newhire'), '/api/recruiting', {}).checked, false);
});

test(
  '지원자 메모 · 전환은 본문에 따라 역할을 가린다',
  silence(async () => {
    const { missions } = make(() => ({}));
    await assert.rejects(
      missions.updateCandidate('C-1042', { hrNote: '메모' }, { role: 'leader' }),
      { status: 403 },
    );
    await assert.rejects(
      missions.updateCandidate('C-1043', { status: 'APPROVED' }, { role: 'hr' }),
      { status: 403 },
    );
    assert.equal(
      (await missions.updateCandidate('C-1042', { hrNote: '메모' }, { role: 'hr' })).hrNote,
      '메모',
    );
    assert.equal(
      (await missions.updateCandidate('C-1043', { status: 'APPROVED' }, { role: 'leader' })).status,
      'APPROVED',
    );
    assert.equal(
      (await missions.updateCandidate('C-1044', { hrNote: '헤더 없음' })).hrNote,
      '헤더 없음',
    );
  }),
);

test(
  '정기 실행: 수습 기한 · 밀린 리더 판단 · 지난 후속 조치',
  silence(async () => {
    const s = make(() => ({}));
    const at = (iso) => createCronTasks({ ...s, now: () => new Date(iso) });

    // 수습: P-202 (2026-09-01 입사 → 12-01 종료). 기준을 확정해야 대상이 된다
    assert.deepEqual(await at('2026-11-20T00:00:00Z')['probation.deadline'](), {
      notified: 0,
      workItems: 0,
    });
    await s.missions.confirmCriteria('P-202', { items: [{ title: '가', question: '나?' }] });
    assert.deepEqual(await at('2026-11-10T00:00:00Z')['probation.deadline'](), {
      notified: 0,
      workItems: 0,
    }); // 21일 전
    assert.deepEqual(await at('2026-11-20T00:00:00Z')['probation.deadline'](), {
      notified: 2,
      workItems: 1,
    }); // 11일 전 → d14
    assert.deepEqual(await at('2026-11-21T00:00:00Z')['probation.deadline'](), {
      notified: 0,
      workItems: 0,
    }); // 같은 기준일은 한 번
    assert.deepEqual(await at('2026-11-26T00:00:00Z')['probation.deadline'](), {
      notified: 2,
      workItems: 0,
    }); // 5일 전 → d7

    // 채용: 전환 기록이 없는 예시 지원자(C-1043)는 건너뛰고, 전환한 지 3영업일이 넘은 지원자만 알린다
    assert.deepEqual(await at('2026-12-20T00:00:00Z')['recruiting.stale'](), { notified: 0 });
    await s.missions.updateCandidate('C-1042', { status: 'LEADER_APPROVAL' });
    const moved = new Date();
    const later = (days) => new Date(moved.getTime() + days * 86400_000).toISOString();
    assert.deepEqual(await at(later(1))['recruiting.stale'](), { notified: 0 });
    assert.deepEqual(await at(later(8))['recruiting.stale'](), { notified: 1 });

    // 원온원: A-1 (기한 2026-12-05, 진행 중)
    assert.deepEqual(await at('2026-12-04T00:00:00Z')['one-on-one.overdue'](), { notified: 0 });
    assert.deepEqual(await at('2026-12-08T00:00:00Z')['one-on-one.overdue'](), { notified: 1 });
  }),
);

test(
  '원온원: 읽어 온 기록을 넣고 요약 카드와 집계를 만든다 (본문은 저장하지 않는다)',
  silence(async () => {
    const records = [
      {
        id: 'DP-01-1',
        memberNo: '구성원-01',
        team: '개발팀',
        round: '1차',
        date: '2026-03-05',
        body: '면담 본문 비밀문장 문의 010-1111-2222',
      },
      {
        id: 'DP-02-1',
        memberNo: '구성원-02',
        team: '영업팀',
        round: '1차',
        date: '2026-03-12',
        body: '다른 면담 본문',
      },
    ];
    const source = {
      name: 'fake',
      available: () => true,
      listRecords: () => records,
      getRecord: (id) => records.find((r) => r.id === id),
    };
    const { missions, runner, llm } = make(
      () => ({
        summary: '요청 창구가 없어 우선순위가 자주 바뀝니다.',
        tags: ['우선순위'],
        questions: ['질문?'],
        issues: { process: 2, communication: 9, growth: 0 },
        needsAction: true,
      }),
      { source },
    );
    const { job } = await missions.resync();
    assert.ok(job.id);
    await runner.tick();
    assert.ok(!llm.calls[0].user.includes('010-1111-2222')); // 연락처는 한 번 더 가린다
    const view = await missions.getOneOnOne();
    assert.equal(view.records.length, 5);
    const one = view.records.find((r) => r.id === 'DP-01-1');
    assert.equal(one.status.label, '조치 필요');
    assert.ok(!JSON.stringify(view).includes('비밀문장'));
    assert.equal(view.sync.count, 5);
    assert.equal(view.keywords.items[0].label, '우선순위');
    assert.deepEqual(view.teamIssues.rows.map((r) => r.label).sort(), [
      '개발팀 (1건)',
      '영업팀 (1건)',
    ]);
    assert.equal(view.teamIssues.rows[0].values.communication, 5); // 0~5 로 자른다
    // 다시 돌려도 같은 기록을 또 넣지 않는다
    await missions.resync();
    await runner.tick();
    assert.equal((await missions.getOneOnOne()).records.length, 5);
  }),
);

test(
  '온보딩: 예시 체크리스트는 지금까지처럼 전체가 기준이다',
  silence(async () => {
    const { onboarding } = make(() => ({}));
    const s = await onboarding.getState();
    assert.equal(s.checklist.length, 20);
    assert.equal(s.checklistTotal, 20);
    assert.equal(s.hire.id, 'H-01');
    const r = await onboarding.remind();
    assert.equal(r.notifications.length, r.count);
  }),
);

test(
  '온보딩: 데이터팩 56항목 — 입사자 항목 기준 · 기한 · 담당별 지난 항목',
  { skip: !existsSync(DEFAULT_DATAPACK_DIR) && '데이터팩 폴더가 없음' },
  silence(async () => {
    const s = make(() => ({}), {
      env: { ONBOARDING_CHECKLIST: 'datapack', ONBOARDING_HIRE_ID: 'E-15' },
    });
    const state = await s.onboarding.getState();
    assert.equal(state.hire.name, '채다온');
    assert.equal(state.checklistAll.total, 56);
    assert.equal(state.checklistAll.done, 47);
    assert.equal(state.checklist.length, state.checklistTotal);
    assert.ok(
      state.checklist.length < 56 &&
        state.checklist.every((c) => c.owner === '입사자' || c.coOwner.includes('입사자')),
    );
    assert.equal(
      state.hires.find((h) => h.id === 'E-15').done,
      state.checklist.filter((c) => c.done).length,
    );

    const hr = await s.onboarding.hireChecklist('E-15', { owner: '총무' });
    assert.ok(
      hr.items.length > 0 &&
        hr.items.every((c) => c.owner === '총무' || c.coOwner?.includes('총무')),
    );
    assert.equal(hr.progress.all.total, 56);

    // 입사자 역할은 인사 담당 항목을 체크할 수 없다
    await assert.rejects(
      s.onboarding.setCheck({ hireId: 'E-15', itemId: 'ON-02', done: true }, { role: 'newhire' }),
      { status: 403 },
    );
    await s.onboarding.setCheck(
      { hireId: 'E-15', itemId: 'ON-32', done: true, doneBy: '채다온' },
      { role: 'newhire' },
    );
    const mine = (await s.onboarding.hireChecklist('E-15')).items.find((c) => c.id === 'ON-32');
    assert.equal(mine.done, true);
    assert.equal(mine.doneBy, '채다온');
    assert.equal(mine.dueDate, '2026-11-25'); // 체크해도 기한이 지워지지 않는다

    const groups = (await s.onboarding.overdueByOwner('2026-11-24')).filter(
      (g) => g.hireId === 'E-15',
    );
    assert.deepEqual(groups.map((g) => g.owner).sort(), ['리더', '인사', '입사자']); // ON-49 · ON-52 · ON-07
    const tasks = createCronTasks({ ...s, now: () => new Date('2026-11-24T00:00:00Z') });
    const due = await tasks['onboarding.due']();
    assert.ok(due.notified >= 3);
    assert.equal((await tasks['onboarding.due']()).notified, 0); // 하루 한 번
  }),
);
