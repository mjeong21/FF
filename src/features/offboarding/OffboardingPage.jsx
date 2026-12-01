import { useState } from 'react';
import { FileSearch, ServerOff } from 'lucide-react';
import { formatDate, formatDateTime } from '@/lib/format';
import { useUiStore } from '@/stores/uiStore';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { EmptyState, PageSkeleton } from '@/components/ui/States';
import { Table, TableContainer, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { AiDraftPanel } from '@/components/ai/AiDraftPanel';
import { BarList } from '@/components/charts/BarList';
import { useOffboardingData } from './api';
import { AgentRunCard } from './AgentRunCard';
import { RecordDetailDialog } from './RecordDetailDialog';
import { AiReport, HrReviewPanel } from './ReportReview';
import { TaskList } from './TaskList';

/**
 * 오프보딩 — 기능 흐름
 * 1 기록 불러오기 · 2 사유 분류 · 3 반복 이슈 · 4 개선 인사이트  → AI 에이전트 (server/offboarding/agent.js)
 * 5 HR 검토 · 6 리더 전달 · 후속 기록                              → 사람 (HrReviewPanel, TaskList)
 */
export default function OffboardingPage() {
  const query = useOffboardingData();
  if (query.isPending) return <PageSkeleton />;
  if (query.isError) {
    return (
      <Card>
        <EmptyState
          icon={ServerOff}
          title="오프보딩 API 서버에 연결할 수 없습니다"
          description={`${query.error.message} — 터미널에서 npm run dev:server (또는 npm run dev:all) 로 API 서버를 실행해 주세요.`}
          action={<Button onClick={() => query.refetch()}>다시 연결</Button>}
        />
      </Card>
    );
  }
  return <Offboarding data={query.data} />;
}

function Offboarding({ data }) {
  const role = useUiStore((s) => s.role);
  const [openRecord, setOpenRecord] = useState(null);
  const { aggregates, categories, report } = data;
  const hasAnalysis = aggregates.totals.analyzed > 0;

  return (
    <div className="flex flex-col gap-6">
      <AgentRunCard data={data} canRun={role === 'hr'} />

      {/* 2~3: 분류 · 조직별 현황 */}
      <div className="grid grid-cols-1 items-stretch gap-6 xl:grid-cols-12">
        <AiDraftPanel
          className="xl:col-span-6"
          title={`AI 퇴사 사유 분류 (${aggregates.totals.analyzed}건)`}
          kind="analysis"
          generatedAt={report ? formatDateTime(report.generatedAt) : undefined}
          footnote={hasAnalysis ? undefined : false}
        >
          {hasAnalysis ? (
            <>
              <BarList
                caption="본인이 밝힌 주 퇴사 사유 분류"
                items={aggregates.primaryReasons.map((p) => ({ label: p.label, count: p.count }))}
              />
              {aggregates.totals.records > aggregates.totals.interviewed && (
                <p className="type-body-sm text-on-surface-variant">
                  인터뷰를 하지 않은 {aggregates.totals.records - aggregates.totals.interviewed}건은 분류에서
                  제외했습니다.
                </p>
              )}
            </>
          ) : (
            <p className="type-body-sm text-on-surface-variant">
              아직 분석 결과가 없습니다. 위에서 AI 분석을 실행해 주세요.
            </p>
          )}
        </AiDraftPanel>

        <Card className="flex h-full flex-col gap-4 xl:col-span-6">
          <CardHeader
            title="조직별 퇴사 현황"
            description="퇴사 건수는 퇴사자 관리 DB 기준, 주요 이슈는 AI 분류 기준입니다."
          />
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            {aggregates.byDivision.map((d) => (
              <li
                key={d.division}
                className="flex flex-col gap-1 rounded-base border border-outline-variant bg-surface-container-low p-3"
              >
                <span className="type-label-md text-on-surface-variant">{d.division}</span>
                <span className="type-headline-lg text-on-surface tabular-nums">{d.total}건</span>
                {d.topCategory ? (
                  <span className="flex flex-wrap items-center gap-1 type-body-sm text-on-surface-variant">
                    <Badge tone="ai">AI</Badge>
                    {d.topCategory.label}
                    <span className="tabular-nums">({d.topCategory.count}건)</span>
                  </span>
                ) : (
                  <span className="type-body-sm text-on-surface-variant">분석된 인터뷰 없음</span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>

      {/* 기록 목록 + 4~6: 보고서 · HR 검토 · 과제 */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <Card as="section" padded={false} aria-labelledby="records-title" className="overflow-hidden xl:col-span-5">
          <CardHeader
            className="border-b border-outline-variant p-4"
            title={<span id="records-title">퇴사 기록 (익명화)</span>}
            description="행을 누르면 정리본과 AI 분류 근거를 볼 수 있습니다."
            actions={
              <span className="type-mono-sm text-on-surface-variant tabular-nums">{data.records.length}건</span>
            }
          />
          <TableContainer>
            <Table>
              <THead>
                <tr>
                  <Th>기록 ID · 조직</Th>
                  <Th>AI 분류 (주 사유)</Th>
                </tr>
              </THead>
              <TBody>
                {[...data.records].reverse().map((r) => (
                  <Tr key={r.id} selected={openRecord === r.id} onActivate={() => setOpenRecord(r.id)}>
                    <Td>
                      <div className="type-mono-sm text-on-surface">
                        {r.id} · {r.division}
                      </div>
                      <div className="type-body-sm text-on-surface-variant tabular-nums">
                        {r.team} · 근속 {r.tenure} · {formatDate(r.exitDate)}
                      </div>
                    </Td>
                    <Td>
                      {r.analysis ? (
                        <Badge tone="ai">{categories[r.analysis.primaryCategory]}</Badge>
                      ) : (
                        <Badge tone="neutral">{r.hasInterview ? '분석 전' : `인터뷰 없음 · ${r.endType}`}</Badge>
                      )}
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </TableContainer>
        </Card>

        <section aria-label="조직 개선 인사이트 및 후속 조치" className="flex flex-col gap-4 xl:col-span-7">
          {report ? (
            <>
              <AiReport report={report} categories={categories} onOpenRecord={setOpenRecord} />
              <HrReviewPanel key={report.id} report={report} editable={role === 'hr'} locked={role !== 'hr'} />
            </>
          ) : (
            <Card>
              <EmptyState
                icon={FileSearch}
                title="아직 조직 개선 보고서가 없습니다"
                description="AI 분석을 실행하면 반복 이슈와 개선 과제 초안이 여기에 만들어지고, HR 담당자가 검토해 리더에게 전달합니다."
              />
            </Card>
          )}
          <TaskList tasks={data.tasks} role={role} />
        </section>
      </div>

      <RecordDetailDialog recordId={openRecord} categories={categories} onClose={() => setOpenRecord(null)} />
    </div>
  );
}
