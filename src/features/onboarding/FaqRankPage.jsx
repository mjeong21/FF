import { Link } from 'react-router';
import { MessagesSquare } from 'lucide-react';
import { formatDateTime } from '@/lib/format';
import { useOnboardingStore } from '@/stores/onboardingStore';
import { StatusPill } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { Table, TableContainer, TBody, Td, Th, THead } from '@/components/ui/Table';
import { EmptyState } from '@/components/ui/States';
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
  const items = faq.items;

  return (
    <div className="flex flex-col gap-6">
      {/* 질문 기록을 센 집계다 (AI 분석이 아니므로 AI 패널을 쓰지 않는다) */}
      <Card as="section" aria-labelledby="faq-summary-title" className="flex flex-col gap-3">
        <CardHeader
          title={<span id="faq-summary-title">최근 {faq.days}일 온보딩 도우미 질문 집계</span>}
          actions={
            <Link
              to="/onboarding/questions"
              className="inline-flex h-8 items-center gap-1.5 rounded-base bg-primary px-3 type-label-md text-on-primary transition-state hover:bg-primary-container"
            >
              미답변 질문 등록하기
              {pendingCount > 0 && <span className="tabular-nums">({pendingCount})</span>}
            </Link>
          }
        />
        {faq.totalAnalyzed ? (
          <p className="type-body-md text-on-surface tabular-nums">
            질문 {faq.totalAnalyzed}건 가운데 상위 {items.length}개 주제가 {faq.topShare}%를
            차지합니다. 도우미가 답하지 못했거나 확인이 필요해 HR 담당자에게 넘긴 질문은{' '}
            {faq.escalated}건입니다.
          </p>
        ) : (
          <p className="type-body-md text-on-surface-variant">아직 기록된 질문이 없습니다.</p>
        )}
        <p className="type-mono-sm text-on-surface-variant tabular-nums">
          집계 시각 {formatDateTime(faq.generatedAt)}
        </p>
      </Card>

      <Card as="section" padded={false} aria-labelledby="faq-title" className="overflow-hidden">
        <CardHeader
          className="border-b border-outline-variant px-6 py-4"
          title={<span id="faq-title">질문 빈도 TOP {items.length || 5}</span>}
          actions={
            <span className="type-mono-sm text-on-surface-variant tabular-nums">
              총 {faq.totalAnalyzed}건 집계
            </span>
          }
        />
        {items.length === 0 ? (
          <EmptyState
            icon={MessagesSquare}
            title="아직 집계할 질문이 없습니다"
            description="입사자가 온보딩 도우미에 질문하면 같은 주제끼리 묶어 순위를 보여 줍니다."
          />
        ) : (
          <TableContainer>
            <Table>
              <THead>
                <tr>
                  <Th className="pl-6">순위</Th>
                  <Th>대표 질문 · 분류</Th>
                  <Th align="right">질문 횟수</Th>
                  <Th>답의 출처</Th>
                  <Th align="right" className="pr-6">
                    도우미 응답 상태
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
                        {f.covered ? '자동 응답' : '보강 필요'}
                      </StatusPill>
                    </Td>
                  </tr>
                ))}
              </TBody>
            </Table>
          </TableContainer>
        )}
      </Card>
    </div>
  );
}
