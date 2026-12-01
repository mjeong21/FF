import { z } from 'zod';
import { CATEGORIES, CATEGORY_KEYS } from './categories.js';
import { getInterviewSummary, listRecords, normalizeForQuote } from './repository.js';
import { aggregate } from './aggregate.js';

/**
 * 오프보딩 에이전트 도구 — AI 제공자와 무관한 정의
 * { name, description, schema(zod), run(input) → string }
 * 제공자 어댑터(providers/*)가 각 SDK 형식으로 바꿔 쓴다. 입력은 어댑터가 schema 로 검증한 뒤 run 에 넘긴다.
 *
 * 저장 도구는 서버가 근거를 검증한다: 인용문이 실제 정리본에 있는지, 참조 기록이 분석된 기록인지.
 * 틀리면 저장하지 않고 고칠 점을 돌려줘 에이전트가 다시 시도하게 한다.
 */

const categoryEnum = z.enum(/** @type {[string, ...string[]]} */ (CATEGORY_KEYS));
const categoryGuide = Object.entries(CATEGORIES)
  .map(([k, v]) => `${k}=${v}`)
  .join(', ');

/**
 * @param {(type: string, message: string) => void} log 진행 로그
 * @param {{ analyses: Record<string, any>, report: any, texts: Record<string, string|null> }} ctx 실행 컨텍스트
 */
export function buildTools(log, ctx) {
  const readText = async (id) => {
    if (!(id in ctx.texts)) ctx.texts[id] = await getInterviewSummary(id);
    return ctx.texts[id];
  };
  const quoteExists = (text, quote) => normalizeForQuote(text).includes(normalizeForQuote(quote));

  return [
    {
      name: 'list_exit_records',
      description:
        '올해 퇴사 기록 목록을 가져온다. 이름은 없고 기록 ID · 소속 · 재직 기간 · 종료 유형 · 인터뷰 여부가 있다.',
      schema: z.object({}),
      run: async () => {
        const records = await listRecords();
        log(
          'tool',
          `퇴사 기록 ${records.length}건을 불러왔습니다 (인터뷰 ${records.filter((r) => r.hasInterview).length}건).`,
        );
        return JSON.stringify(records);
      },
    },
    {
      name: 'get_interview_summary',
      description:
        '퇴사 인터뷰 정리본(리더 공유용 층)을 가져온다. 사람 이름은 역할 이름으로 바뀌어 있다. 인터뷰가 없으면 그렇다고 알려 준다.',
      schema: z.object({ recordId: z.string().describe('예: EXIT-2026-06') }),
      run: async ({ recordId }) => {
        const text = await readText(recordId);
        if (text === null) return JSON.stringify({ recordId, interview: null, note: '인터뷰 기록 없음' });
        log('tool', `${recordId} 인터뷰 정리본을 읽었습니다.`);
        return text;
      },
    },
    {
      name: 'save_record_analysis',
      description: `한 퇴사 기록의 분류 결과를 저장한다. 분류 값: ${categoryGuide}. quote 는 정리본 문장을 그대로 옮겨야 하며, 정리본에 없는 인용은 거절된다.`,
      schema: z.object({
        recordId: z.string(),
        statedReason: z.string().describe('본인이 밝힌 퇴사 이유를 한 문장으로'),
        primaryCategory: categoryEnum,
        categories: z.array(categoryEnum).describe('primaryCategory 외에 드러난 이슈 분류'),
        issues: z
          .array(
            z.object({
              category: categoryEnum,
              summary: z.string().describe('구조 · 제도 관점의 한 문장 요약'),
              quote: z.string().describe('근거가 되는 정리본 문장 그대로'),
            }),
          )
          .min(1),
        positives: z.array(z.string()).describe('잘 작동했다고 말한 점'),
        suggestions: z.array(z.string()).describe('퇴사자가 직접 제안한 개선안'),
      }),
      run: async (input) => {
        const text = await readText(input.recordId);
        if (text === null) return '이 기록은 인터뷰가 없어 분석 대상이 아닙니다.';
        const bad = input.issues.filter((i) => !quoteExists(text, i.quote)).map((i) => i.quote);
        if (bad.length) {
          return `저장하지 않았습니다. 다음 인용이 정리본에 없습니다. 정리본 문장을 그대로 옮겨 다시 저장하세요: ${JSON.stringify(bad)}`;
        }
        ctx.analyses[input.recordId] = { ...input, analyzedAt: new Date().toISOString() };
        log('tool', `${input.recordId} 분류 저장 — ${CATEGORIES[input.primaryCategory]}`);
        return '저장했습니다.';
      },
    },
    {
      name: 'get_aggregates',
      description:
        '지금까지 저장한 분류의 집계(사유별 · 조직별 건수, 2건 이상 반복 이슈, 아직 분석하지 않은 기록)를 가져온다.',
      schema: z.object({}),
      run: async () => {
        const result = aggregate(await listRecords(), ctx.analyses);
        log(
          'tool',
          `집계 확인 — 분석 ${result.totals.analyzed}/${result.totals.interviewed}건, 반복 이슈 ${result.recurringIssues.length}개`,
        );
        return JSON.stringify(result);
      },
    },
    {
      name: 'save_insight_report',
      description:
        '조직 개선 인사이트 보고서 초안을 저장한다. 모든 recordId 는 분석을 저장한 기록이어야 하고, evidence.quote 는 해당 기록 정리본 문장 그대로여야 한다.',
      schema: z.object({
        summary: z.string().describe('HR 담당자가 먼저 읽을 2~4문장 요약'),
        commonIssues: z
          .array(
            z.object({
              title: z.string(),
              category: categoryEnum,
              description: z.string(),
              recordIds: z.array(z.string()).min(2),
              evidence: z.array(z.object({ recordId: z.string(), quote: z.string() })).min(1),
            }),
          )
          .min(1),
        recommendations: z
          .array(
            z.object({
              title: z.string(),
              description: z.string().describe('무엇을 · 어떻게 시작할지'),
              targetDivision: z.string().describe('대상 조직 (예: 영업본부, 전사)'),
              ownerRole: z.string().describe('담당 역할 (예: 본부장, 인사 담당자)'),
              priority: z.enum(['high', 'medium', 'low']),
              relatedIssues: z.array(z.string()).describe('관련 commonIssues 의 title'),
            }),
          )
          .min(1),
        caveats: z.array(z.string()),
      }),
      run: async (input) => {
        const problems = [];
        for (const issue of input.commonIssues) {
          for (const id of issue.recordIds) {
            if (!ctx.analyses[id]) problems.push(`${issue.title}: ${id} 는 분석을 저장하지 않은 기록`);
          }
          for (const ev of issue.evidence) {
            const text = ctx.texts[ev.recordId];
            if (!text || !quoteExists(text, ev.quote)) {
              problems.push(`${issue.title}: ${ev.recordId} 정리본에 없는 인용 "${ev.quote}"`);
            }
          }
        }
        if (problems.length) return `저장하지 않았습니다. 고칠 점: ${JSON.stringify(problems)}`;
        ctx.report = {
          summary: input.summary,
          commonIssues: input.commonIssues.map((x, i) => ({ id: `issue-${i + 1}`, ...x })),
          recommendations: input.recommendations.map((x, i) => ({ id: `rec-${i + 1}`, ...x })),
          caveats: input.caveats,
        };
        log(
          'tool',
          `보고서 초안 저장 — 반복 이슈 ${input.commonIssues.length}개, 개선 과제 ${input.recommendations.length}개`,
        );
        return '저장했습니다.';
      },
    },
  ];
}
