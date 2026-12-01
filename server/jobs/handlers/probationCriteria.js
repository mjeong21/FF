// 작업 probation.criteria — 수습 평가 항목 · 질문 초안을 만든다. 설계: docs/jobs-design.md 2-4
// AI 입력에는 포지션과 같은 포지션의 과거 평가 기준만 넣는다 (대상자 이름 · 평가 내용은 넣지 않는다).
// 초안만 만든다 — 확정(criteria.confirmed)은 사람이 한다.
import { PermanentError } from '../runner.js';

export const PROMPT_VERSION = 'probation.criteria/1';

const SYSTEM = `당신은 HR 담당자의 수습 평가 준비를 돕는 조수입니다.
주어진 포지션과 과거 평가 기준만 근거로, 수습 3개월 평가에 쓸 평가 항목과 질문 초안을 만듭니다.

규칙:
- 받은 자료에 없는 회사 제도·수치·사람 이름을 지어내지 않습니다.
- 항목은 3~5개. 각 항목은 평가자가 관찰한 행동으로 답할 수 있는 질문 하나를 가집니다.
- title 은 "영역 · 세부" 형식으로 30자 이내, question 은 "~했는가?" 로 끝나는 한 문장.
- 합격·불합격, 전환 여부 같은 판단은 쓰지 않습니다. 판단은 리더가 합니다.
- 아래 JSON 만 출력합니다. 설명·머리말·코드블록 표시를 붙이지 않습니다.

{"items":[{"title":"...","question":"..."}]}`;

function validate(data) {
  const items = Array.isArray(data?.items) ? data.items : [];
  const clean = items
    .map((i) => ({
      title: typeof i?.title === 'string' ? i.title.trim().slice(0, 100) : '',
      question: typeof i?.question === 'string' ? i.question.trim().slice(0, 500) : '',
    }))
    .filter((i) => i.title && i.question);
  if (clean.length < 2 || clean.length > 6)
    throw new Error(`평가 항목 수가 맞지 않습니다 (${clean.length}개)`);
  return clean;
}

export const createProbationCriteriaHandler =
  ({ missions, llm }) =>
  async (job) => {
    const id = job.payload.targetId;
    const input = await missions.criteriaInput(id).catch((e) => {
      throw e.status === 404 ? new PermanentError(e.message) : e;
    });
    if (input.locked) throw new PermanentError(input.locked);

    const past = input.pastRecords.length
      ? input.pastRecords.map((r) => `- ${r.title}: ${r.summary}`).join('\n')
      : '(같은 포지션의 과거 평가 기록 없음)';
    const current = input.currentItems.length
      ? input.currentItems.map((i) => `- ${i.title}: ${i.question}`).join('\n')
      : '(없음)';
    const { data: items, model } = await llm.completeJson({
      system: SYSTEM,
      user: `포지션: ${input.position}\n소속: ${input.team}\n\n[같은 포지션의 과거 평가 기준]\n${past}\n\n[지금 초안 — 표현을 그대로 반복하지 말고 보완]\n${current}`,
      maxTokens: 900,
      validate,
    });
    const saved = await missions.applyCriteriaDraft(id, items);
    if (!saved)
      throw new PermanentError(
        '그 사이 기준이 확정됐거나 평가가 시작돼 초안을 반영하지 않았습니다',
      );
    return { result: { items: items.length, promptVersion: PROMPT_VERSION }, model };
  };
