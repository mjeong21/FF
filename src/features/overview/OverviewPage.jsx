import { Link, useNavigate } from 'react-router';
import { ArrowRight, Sparkles } from 'lucide-react';
import { useOverview } from '@/lib/api';
import { formatDate, formatNumber } from '@/lib/format';
import { Card, CardHeader, KpiCard } from '@/components/ui/Card';
import { Badge, StatusPill } from '@/components/ui/Badge';
import { QueryBoundary } from '@/components/ui/States';
import { Table, TableContainer, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';

export default function OverviewPage() {
  const query = useOverview();
  return <QueryBoundary query={query}>{(data) => <Overview data={data} />}</QueryBoundary>;
}

function Overview({ data }) {
  const navigate = useNavigate();

  return (
    <div className="flex flex-col gap-6">
      {/* KPI */}
      <section aria-label="핵심 운영 지표" className="flex flex-col gap-3">
        <p className="type-body-sm text-on-surface-variant">
          기준일 <span className="tabular-nums">{formatDate(data.asOf)}</span>
        </p>
        <div className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {data.kpis.map((kpi) => (
            <KpiCard
              key={kpi.id}
              label={kpi.label}
              value={`${formatNumber(kpi.value)}${kpi.unit}`}
              description={kpi.description}
              badge={
                <StatusPill tone={kpi.badge.tone} icon={kpi.badge.tone === 'ai' ? Sparkles : undefined}>
                  {kpi.badge.label}
                </StatusPill>
              }
            />
          ))}
        </div>
      </section>

      {/* 5대 미션 */}
      <section aria-labelledby="missions-title" className="flex flex-col gap-4">
        <div>
          <h2 id="missions-title" className="type-headline-md text-on-surface">
            5대 핵심 HR 업무 워크스페이스
          </h2>
          <p className="type-body-sm text-on-surface-variant">
            각 미션을 선택해 AI 분석 결과를 검토하고 리더 승인 절차를 진행하세요.
          </p>
        </div>
        <div className="grid grid-cols-1 items-stretch gap-4 md:grid-cols-2 xl:grid-cols-3">
          {data.missions.map((m) => (
            <Card key={m.code} className="flex h-full flex-col justify-between gap-4">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="type-mono-sm text-primary">{m.code}</span>
                  <StatusPill tone={m.badge.tone}>{m.badge.label}</StatusPill>
                </div>
                <h3 className="type-headline-sm text-on-surface">{m.title}</h3>
                <p className="type-body-sm text-pretty text-on-surface-variant">{m.description}</p>
              </div>
              <div className="flex items-center justify-between gap-2 border-t border-outline-variant pt-3">
                <span className="type-body-sm text-on-surface-variant tabular-nums">{m.meta}</span>
                <Link
                  to={m.path}
                  className="inline-flex items-center gap-1 rounded-sm type-label-lg text-primary transition-state hover:underline"
                >
                  워크스페이스 열기
                  <ArrowRight size={16} strokeWidth={1.75} aria-hidden />
                </Link>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* 처리 대기 목록 */}
      <Card as="section" padded={false} aria-labelledby="queue-title" className="overflow-hidden">
        <CardHeader
          className="border-b border-outline-variant px-6 py-4"
          title={<span id="queue-title">오늘의 검토 및 의사결정 대기 목록</span>}
          description="AI 분석이 완료되어 HR 담당자 확인 또는 현업 리더 최종 판단이 필요한 항목입니다."
          actions={
            <span className="type-mono-sm text-on-surface-variant tabular-nums">
              총 {data.queue.length}건
            </span>
          }
        />
        <TableContainer>
          <Table>
            <THead>
              <tr>
                <Th className="pl-6">미션</Th>
                <Th>대상 / 안건</Th>
                <Th>AI 생성 상태</Th>
                <Th>필요한 의사결정</Th>
                <Th align="right" className="pr-6">
                  바로가기
                </Th>
              </tr>
            </THead>
            <TBody>
              {data.queue.map((q) => (
                <Tr key={q.id} onActivate={() => navigate(q.path)}>
                  <Td className="pl-6 type-label-md text-primary">{q.mission}</Td>
                  <Td>
                    <div className="type-label-lg text-on-surface">{q.subject}</div>
                    <div className="type-body-sm text-on-surface-variant">{q.detail}</div>
                  </Td>
                  <Td>
                    <Badge tone="ai" icon={Sparkles}>
                      {q.aiStatus}
                    </Badge>
                  </Td>
                  <Td>
                    <StatusPill tone={q.decision.tone}>{q.decision.label}</StatusPill>
                  </Td>
                  <Td align="right" className="pr-6">
                    <Link
                      to={q.path}
                      onClick={(e) => e.stopPropagation()}
                      className="rounded-sm type-label-md whitespace-nowrap text-primary hover:underline"
                    >
                      {q.action}
                    </Link>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </TableContainer>
      </Card>
    </div>
  );
}
