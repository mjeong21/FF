import { useState } from 'react';
import { AlertOctagon, Send } from 'lucide-react';
import { sendJson, useOffboarding } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { useUiStore } from '@/stores/uiStore';
import { toast } from '@/stores/toastStore';
import { Button } from '@/components/ui/Button';
import { Badge, StatusPill } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { Label, Textarea } from '@/components/ui/Field';
import { QueryBoundary } from '@/components/ui/States';
import { Table, TableContainer, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';
import { AiDraftPanel } from '@/components/ai/AiDraftPanel';
import { ConfirmedMeta, HumanReviewPanel } from '@/components/ai/HumanReviewPanel';
import { BarList } from '@/components/charts/BarList';

export default function OffboardingPage() {
  const query = useOffboarding();
  return <QueryBoundary query={query}>{(data) => <Offboarding data={data} />}</QueryBoundary>;
}

function Offboarding({ data }) {
  const role = useUiStore((s) => s.role);
  const [selectedId, setSelectedId] = useState(data.interviews[0].id);
  const [report, setReport] = useState({
    status: data.report.status,
    hrText: data.report.hrText ?? data.report.aiDraft,
    savedText: data.report.hrText ?? data.report.aiDraft,
    deliveredAt: data.report.deliveredAt ?? null,
  });
  const [tasks, setTasks] = useState(data.tasks);
  const selected = data.interviews.find((i) => i.id === selectedId);
  const delivered = report.status === 'DELIVERED';
  const hrEditable = role === 'hr' && !delivered;
  const dirty = report.hrText !== report.savedText;

  // 서버(DB)에 저장하고, 서버가 돌려준 보고서 · 과제로 바꾼다
  const applyReport = (saved) =>
    setReport({
      status: saved.status,
      hrText: saved.hrText,
      savedText: saved.hrText,
      deliveredAt: saved.deliveredAt ?? null,
    });
  const save = async () => {
    try {
      const r = await sendJson('PATCH', '/api/offboarding/report', { hrText: report.hrText });
      applyReport(r.report);
      toast('보고서 수정 내용을 저장했습니다.');
    } catch (e) {
      toast(`저장하지 못했습니다: ${e.message}`);
    }
  };
  const deliver = async () => {
    try {
      const r = await sendJson('POST', '/api/offboarding/report/deliver', { hrText: report.hrText });
      applyReport(r.report);
      setTasks(r.tasks);
      toast('조직 개선 보고서와 개선 과제를 리더에게 전달했습니다.');
    } catch (e) {
      toast(`전달하지 못했습니다: ${e.message}`);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* 상단 분석 */}
      <div className="grid grid-cols-1 items-stretch gap-6 xl:grid-cols-12">
        <AiDraftPanel
          className="xl:col-span-6"
          title={`AI 퇴사 사유 분류 (${data.reasons.window} · ${data.reasons.total}건)`}
          kind="analysis"
          generatedAt={formatDateTime(data.reasons.generatedAt)}
        >
          <BarList caption="퇴사 사유 유형별 비율" items={data.reasons.items} />
        </AiDraftPanel>

        <AiDraftPanel
          className="xl:col-span-6"
          title="조직별 이탈 이슈 분포 및 반복 패턴"
          kind="analysis"
          footnote={false}
        >
          <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            {data.orgs.map((o) => (
              <li
                key={o.name}
                className="rounded-base border border-outline-variant bg-surface-container-lowest p-3 text-center"
              >
                <div className="type-label-md text-on-surface-variant">{o.name}</div>
                <div className="mt-1 type-headline-lg text-on-surface tabular-nums">{o.count}건</div>
                <div className="type-body-sm text-on-surface-variant">{o.topIssue}</div>
              </li>
            ))}
          </ul>
          <div className="flex items-start gap-2 rounded-base border border-error/30 bg-error-container/40 p-3">
            <AlertOctagon size={18} strokeWidth={1.75} className="mt-0.5 shrink-0 text-error" aria-hidden />
            <p className="type-body-sm text-on-surface">
              <span className="mr-1 type-label-md text-on-error-container">반복 이슈 감지:</span>
              {data.pattern}
            </p>
          </div>
        </AiDraftPanel>
      </div>

      {/* 하단 */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <Card as="section" padded={false} aria-labelledby="interviews-title" className="overflow-hidden xl:col-span-5">
          <CardHeader
            className="border-b border-outline-variant p-4"
            title={<span id="interviews-title">퇴사 인터뷰 기록 (익명화)</span>}
            actions={
              <span className="type-mono-sm text-on-surface-variant tabular-nums">
                최근 {data.interviews.length}건
              </span>
            }
          />
          <TableContainer>
            <Table>
              <THead>
                <tr>
                  <Th>인터뷰 ID · 조직</Th>
                  <Th>AI 분류 사유</Th>
                </tr>
              </THead>
              <TBody>
                {data.interviews.map((i) => (
                  <Tr key={i.id} selected={i.id === selectedId} onActivate={() => setSelectedId(i.id)}>
                    <Td>
                      <div className="type-mono-sm text-on-surface">
                        {i.id} · {i.org}
                      </div>
                      <div className="type-body-sm text-on-surface-variant tabular-nums">
                        {i.tenure} · {formatDate(i.date)}
                      </div>
                    </Td>
                    <Td>
                      <Badge tone="ai">{i.category}</Badge>
                    </Td>
                  </Tr>
                ))}
              </TBody>
            </Table>
          </TableContainer>
          {selected && (
            <div className="border-t border-outline-variant bg-surface-container-low p-4">
              <div className="mb-1 type-label-md text-on-surface-variant">
                <span className="type-mono-sm">{selected.id}</span> 인터뷰 요약
              </div>
              <p className="type-body-sm text-on-surface">{selected.summary}</p>
            </div>
          )}
        </Card>

        <section aria-label="조직 개선 인사이트 및 후속 조치" className="flex flex-col gap-4 xl:col-span-7">
          <AiDraftPanel
            title="조직 개선 인사이트 보고서"
            kind="draft"
            source="퇴사 인터뷰 15건 기반"
            generatedAt={formatDateTime(data.report.generatedAt)}
          >
            <p className="rounded-base border border-outline-variant bg-surface-container-lowest p-3 type-body-sm whitespace-pre-line text-on-surface">
              {data.report.aiDraft}
            </p>
          </AiDraftPanel>

          <HumanReviewPanel
            title="HR 검토 및 수정"
            role="hr"
            owner="박서연 HR 매니저"
            status={
              delivered ? (
                <StatusPill tone="success">리더 전달 완료</StatusPill>
              ) : (
                <StatusPill tone="warning">HR 검토 중</StatusPill>
              )
            }
            locked={role !== 'hr' && !delivered}
            footer={
              hrEditable && (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={report.hrText === data.report.aiDraft}
                    onClick={() => setReport((r) => ({ ...r, hrText: data.report.aiDraft }))}
                  >
                    AI 초안으로 되돌리기
                  </Button>
                  <Button variant="secondary" onClick={save} disabled={!dirty}>
                    보고서 수정 저장
                  </Button>
                  <Button leftIcon={Send} onClick={deliver} disabled={!report.hrText.trim()}>
                    리더에게 개선 과제 전달
                  </Button>
                </>
              )
            }
          >
            <div>
              <Label htmlFor="report-body" className="type-body-sm font-normal text-on-surface-variant">
                리더에게 전달될 최종 보고서 (AI 초안을 바탕으로 HR이 수정)
              </Label>
              <Textarea
                id="report-body"
                rows={5}
                className="type-body-sm"
                value={report.hrText}
                disabled={!hrEditable}
                onChange={(e) => setReport((r) => ({ ...r, hrText: e.target.value }))}
              />
            </div>
            {delivered && <ConfirmedMeta by="박서연 HR 매니저" at={formatDateTime(report.deliveredAt)} />}
          </HumanReviewPanel>

          <Card className="flex flex-col gap-2">
            <CardHeader as="h3" title="리더 전달 과제 및 후속 조치 상태" />
            <ul className="divide-y divide-outline-variant">
              {tasks.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-4 py-3">
                  <div>
                    <div className="type-label-md text-on-surface">{t.title}</div>
                    <div className="type-body-sm text-on-surface-variant tabular-nums">
                      전달 대상: {t.target} ·{' '}
                      {t.doneAt ? `${formatDate(t.doneAt)} 완료` : `기한 ${formatDate(t.due)}`}
                    </div>
                  </div>
                  <StatusPill tone={t.status.tone}>{t.status.label}</StatusPill>
                </li>
              ))}
            </ul>
          </Card>
        </section>
      </div>
    </div>
  );
}
