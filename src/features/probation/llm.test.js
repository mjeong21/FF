import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeResponses, calculateScore, generateQuestions, providers } from './llm.js';
import { companyTargets, normalizeQuestionSource } from './companyCases.js';
import { canSupplementScore, isScoredQuestion, ratingQuestion } from './assessmentScale.js';

test('리더 항목별 점수만 확정된 비중과 환산표로 계산', () => {
  const items = [{ weight: '60' }, { weight: '40' }];
  const answers = [{ score: '5' }, { score: '3' }];
  assert.equal(calculateScore(items, answers, true), 88);
  assert.equal(calculateScore(items, answers, false), null);
  assert.equal(calculateScore([{ weight: '10' }], answers, true), null);
  assert.equal(calculateScore(items, [{ score: '2.5' }, { score: '3' }], true), null);
  assert.equal(calculateScore(items, [{ score: '5' }, { score: '', unrated: true }], true), null);
  assert.equal(calculateScore(items, [{ score: '5' }, { score: '3', unrated: true }], true), null);
});

test('회사 항목명을 유지하고 중복 질문과 제공하지 않은 출처를 제외한다', async () => {
  const original = providers.server.generate;
  try {
    providers.server.generate = async () =>
      JSON.stringify({
        items: [
          { id: 'Q1', source: 'S1', question: '합의한 업무 목표를 어느 정도 달성했나요?' },
          { id: 'Q2', source: 'S1', question: '합의한 업무 목표를 어느 정도 달성했나요?' },
          { id: 'Q3', source: 'S9', question: '업무 태도 기준을 어느 정도 충족했나요?' },
          { id: 'Q4', source: 'S1', question: '목표를 달성한 사례를 설명해 주세요.' },
        ],
      });
    const { items, missing } = await generateQuestions(
      [{ name: 'JD', text: '업무 목표' }],
      ['리더'],
    );
    assert.equal(items.length, 5);
    assert.equal(new Set(items.map((item) => item.title)).size, 5);
    assert.equal(items[0].question, '합의한 업무 목표를 어느 정도 달성했나요?');
    assert.ok(items.every((item) => isScoredQuestion(item.question)));
    assert.ok(items.slice(1).every((item) => item.source === '리더 평가 폼'));
    assert.equal(missing.length, 4);
  } finally {
    providers.server.generate = original;
  }
});

test('서술형 기존 질문을 표시용 점수 질문으로 바꾸고 통과선 평가에만 보완 경로를 연다', () => {
  const item = { title: '성과', question: '업무 결과를 설명해 주세요.' };
  assert.ok(isScoredQuestion(ratingQuestion(item)));
  assert.equal(item.question, '업무 결과를 설명해 주세요.');
  const evaluator = { role: '리더', submittedAt: '2026-12-01', answers: [{ unrated: true }] };
  assert.ok(canSupplementScore({ useCutoff: true }, evaluator));
  assert.equal(canSupplementScore({ useCutoff: false }, evaluator), false);
  assert.equal(canSupplementScore({ useCutoff: true, decision: {} }, evaluator), false);
});

test('회사 동료 문항은 역할과 응답 유형을 유지하고 HR 근태 자료 부족을 표시한다', async () => {
  const { items, missing } = await generateQuestions([], ['같은 팀 동료', '유관 팀 동료', 'HR']);
  assert.ok(items.some((item) => item.role === '같은 팀 동료' && item.type === 'peerScale'));
  assert.ok(items.some((item) => item.role === '같은 팀 동료' && item.restricted));
  assert.ok(
    items.filter((item) => item.role === '유관 팀 동료').every((item) => !/^P[23]-/.test(item.id)),
  );
  assert.ok(missing.some((item) => item.includes('근태')));
});

test('기업 사례는 문서의 회신 상태와 점수·결정을 그대로 재현한다', () => {
  const get = (id) => companyTargets.find((item) => item.id === id).company;
  const scores = (review) =>
    calculateScore(
      review.criteria.filter((item) => item.role === '리더'),
      review.evaluators.find((item) => item.role === '리더').answers,
      review.useCutoff,
    );
  assert.equal(get('E-15').evaluators.filter((item) => item.submittedAt).length, 1);
  assert.equal(get('E-15').decision, null);
  assert.equal(get('E-15').evaluators[2].reminders.length, 1);
  assert.equal(scores(get('E-14')), null);
  assert.equal(scores(get('E-23')), 82.75);
  assert.equal(scores(get('E-29')), 79.75);
  assert.equal(get('E-29').evaluators[0].opinion, '통과 (정규 전환)');
  assert.equal(get('E-29').decision.outcome, '조건부 통과');
});

test('분석은 실제 제출 근거 ID가 붙은 항목만 표시한다', async () => {
  const original = providers.server.generate;
  try {
    providers.server.generate = async () =>
      JSON.stringify({
        items: [
          { section: '강점', text: '실제 응답 근거', evidence: ['E1'] },
          { section: '강점', text: '없는 근거', evidence: ['E2'] },
        ],
      });
    const result = await analyzeResponses([{ id: 'E1', comment: '제공된 근거' }]);
    assert.equal(result.length, 1);
    assert.deepEqual(result[0].evidence, ['E1']);
  } finally {
    providers.server.generate = original;
  }
});

test('기존에 저장한 채용 공통 자료를 수습 양식으로 바꾸고 기본 질문은 모델 호출 없이 준비한다', async () => {
  const source = normalizeQuestionSource({
    name: '회사 공통 역량 참고',
    file: '01_채용/03_평가기준/00_공통_평가기준.md',
    text: '1차 면접 절차 문구',
  });
  assert.equal(source.kind, 'standard');
  assert.ok(!source.text.includes('1차 면접'));
  const original = providers.server.generate;
  try {
    providers.server.generate = async () => assert.fail('기본 문항은 모델에서 생성하지 않습니다.');
    const result = await generateQuestions([source], ['리더']);
    assert.equal(result.items.length, 5);
    assert.ok(result.items.every((item) => item.source === '리더 평가 폼'));
  } finally {
    providers.server.generate = original;
  }
});
