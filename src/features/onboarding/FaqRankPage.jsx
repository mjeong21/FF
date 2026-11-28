import { Link } from 'react-router';
import { formatDateTime } from '@/lib/format';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { StatusPill } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { Table, TableContainer, TBody, Td, Th, THead } from '@/components/ui/Table';
import { AiDraftPanel } from '@/components/ai/AiDraftPanel';
import { OnboardingBoundary } from './OnboardingBoundary';

export default function FaqRankPage() {
  return (
    <OnboardingBoundary hrOnly>
      <FaqRank />
    </OnboardingBoundary>
  );
}

function FaqRank() {
  const faq = useOnboardingStore((s) => s.faq);
  const questions = useOnboardingStore((s) => s.questions);
  const pendingCount = questions.filter((q) => q.status === 'pending').length;

  // 미답변 질문과 연결된 항목은 HR 답변(전체 반영) 등록 시 자동 응답으로 전환
  const items = faq.items.map((f) => {
    if (!f.questionId) return { ...f, covered: true };
    const q = questions.find((x) => x.id === f.questionId);
    const covered = q?.status === 'answered' && q.scope === 'all';
    return { ...f, covered, source: covered ? q.source : '가이드 미반영 (HR 전달 중)' };
  });

  return (
    <div className="flex flex-col gap-6">
      <AiDraftPanel
        as="section"
        title="최근 30일 온보딩 도우미 질문 패턴 분석"
        kind="analysis"
        generatedAt={formatDateTime(faq.generatedAt)}
        actions={
          <Link
            to="/onboarding/questions"
            className="inline-flex h-8 items-center gap-1.5 rounded-base bg-primary px-3 type-label-md text-on-primary transition-state hover:bg-primary-container"
          >
            미답변 질문 등록하기
            {pendingCount > 0 && <span className="tabular-nums">({pendingCount})</span>}
          </Link>
        }
      >
        <p className="type-body-md text-on-surface">{faq.insight}</p>
      </AiDraftPanel>

      <Card as="section" padded={false} aria-labelledby="faq-title" className="overflow-hidden">
        <CardHeader
          className="border-b border-outline-variant px-6 py-4"
          title={<span id="faq-title">질문 빈도 TOP {items.length}</span>}
          actions={
            <span className="type-mono-sm text-on-surface-variant tabular-nums">
              총 {faq.totalAnalyzed}건 분석
            </span>
          }
        />
        <TableContainer>
          <Table>
            <THead>
              <tr>
                <Th className="pl-6">순위</Th>
                <Th>대표 질문 · 카테고리</Th>
                <Th align="right">질문 횟수</Th>
                <Th>연동 가이드 출처</Th>
                <Th align="right" className="pr-6">
                  AI 응답 상태
                </Th>
              </tr>
            </THead>
            <TBody>
              {items.map((f) => (
                <tr key={f.rank}>
                  <Td className="pl-6 type-mono-sm text-primary tabular-nums">{f.rank}위</Td>
                  <Td>
                    <div className="type-label-lg text-on-surface">{f.question}</div>
                    <div className="type-body-sm text-on-surface-variant">{f.category}</div>
                  </Td>
                  <Td align="right" className="type-mono-sm text-on-surface tabular-nums">
                    {f.count}회
                  </Td>
                  <Td className="type-body-sm text-on-surface-variant">{f.source}</Td>
                  <Td align="right" className="pr-6">
                    <StatusPill tone={f.covered ? 'success' : 'warning'}>
                      {f.covered ? '자동 응답 완료' : '보강 필요'}
                    </StatusPill>
                  </Td>
                </tr>
              ))}
            </TBody>
          </Table>
        </TableContainer>
      </Card>
    </div>
  );
}
