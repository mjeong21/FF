import { formatDateTime } from '@/lib/format';
import { AiDraftPanel } from '@/components/ai/AiDraftPanel';
import { Card, CardHeader } from '@/components/ui/Card';
import { Table, TableContainer, TBody, Td, Th, THead } from '@/components/ui/Table';
import { unratedLabel } from './assessmentScale';

export function ExampleResults({ target }) {
  return (
    <>
      <AiDraftPanel
        title="평가 결과 AI 종합 요약"
        kind="analysis"
        headingAs="h3"
        source={`리더·동료 응답 ${target.responses.done}건 취합`}
        generatedAt={formatDateTime(target.results.generatedAt)}
        aside={
          <span className="type-mono-sm text-primary tabular-nums">
            평균 {target.results.average.toFixed(1)} / 5.0
          </span>
        }
      >
        <p className="type-body-md text-on-surface">{target.results.summary}</p>
      </AiDraftPanel>

      <Card padded={false} className="overflow-hidden">
        <CardHeader
          as="h3"
          className="border-b border-outline-variant px-6 py-4"
          title="평가 결과 취합"
          description="기존 예시 데이터의 점수와 코멘트입니다."
        />
        <TableContainer>
          <Table>
            <THead>
              <tr>
                <Th className="pl-6">평가 항목</Th>
                <Th align="right">리더 점수</Th>
                <Th align="right">동료 평균</Th>
                <Th className="pr-6">핵심 코멘트 근거</Th>
              </tr>
            </THead>
            <TBody>
              {target.results.rows.map((r) => (
                <tr key={r.item}>
                  <Td className="pl-6 type-label-md text-on-surface">{r.item}</Td>
                  <Td align="right" className="type-mono-sm text-primary tabular-nums">
                    {r.leader.toFixed(1)} / 5.0
                  </Td>
                  <Td align="right" className="type-mono-sm text-on-surface tabular-nums">
                    {r.peer.toFixed(1)} / 5.0
                  </Td>
                  <Td className="pr-6 type-body-sm text-on-surface-variant">{r.comment}</Td>
                </tr>
              ))}
            </TBody>
          </Table>
        </TableContainer>
      </Card>
    </>
  );
}

export function SubmittedResults({ review }) {
  return (
    <>
      <h4 className="border-t border-outline-variant px-6 py-3 type-label-lg">평가 응답 원본</h4>
      <TableContainer>
        <Table>
          <THead>
            <tr>
              <Th className="pl-6">평가 항목</Th>
              <Th>평가자 역할</Th>
              <Th align="right">점수·참고 척도</Th>
              <Th className="pr-6">코멘트 근거</Th>
            </tr>
          </THead>
          <TBody>
            {review.evaluators
              .filter((evaluator) => evaluator.submittedAt)
              .flatMap((evaluator) => {
                const criteria = review.criteria.filter((item) => item.role === evaluator.role);
                return evaluator.answers.map((answer, index) => (
                  <tr key={`${evaluator.id}-${index}`}>
                    <Td className="pl-6 type-label-md">{criteria[index]?.title}</Td>
                    <Td>{evaluator.role}</Td>
                    <Td align="right" className="type-mono-sm text-primary tabular-nums">
                      {answer.unrated
                        ? unratedLabel
                        : answer.score
                          ? `${answer.score} / 5${evaluator.role === '리더' ? '' : ' (참고)'}`
                          : answer.choice || '—'}
                    </Td>
                    <Td className="pr-6 type-body-sm whitespace-pre-wrap text-on-surface-variant">
                      {answer.comment}
                    </Td>
                  </tr>
                ));
              })}
          </TBody>
        </Table>
      </TableContainer>
    </>
  );
}
