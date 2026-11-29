import { Link, useNavigate, useSearchParams } from 'react-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Sparkles } from 'lucide-react';
import { fetchJson, useWorkItems } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { toast } from '@/stores/toastStore';
import { useUiStore } from '@/stores/uiStore';
import { Button } from '@/components/ui/Button';
import { Badge, StatusPill } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { Table, TableContainer, TBody, Td, Th, THead, Tr } from '@/components/ui/Table';

const VIEWS = [
  { value: 'hr-review', label: 'HR 검토 대기' },
  { value: 'leader-decision', label: '리더 판단 대기' },
  { value: 'pending', label: '전체 대기' },
  { value: 'ai', label: 'AI 처리 (30일)' },
  { value: 'weekly', label: '주간 완료율 대상' },
];
const STAGE_TONE = { hr_review: 'warning', leader_decision: 'info', done: 'success' };

/**
 * 단계별로 할 수 있는 처리와 담당 역할 (SPEC §6 역할 전환: 담당 역할일 때만 누를 수 있다)
 * 서버의 전환 규칙(server/overviewService.js TRANSITIONS)과 짝이다
 */
const ACTIONS = {
  hr_review: {
    role: 'hr',
    items: [
      { to: 'leader_decision', label: '리더에게 판단 요청', variant: 'primary' },
      { to: 'done', label: 'HR 검토로 종결', variant: 'secondary' },
    ],
  },
  leader_decision: {
    role: 'leader',
    items: [
      { to: 'done', label: '판단 완료 처리', variant: 'primary' },
      { to: 'hr_review', label: 'HR에 수정 요청', variant: 'secondary' },
    ],
  },
  done: { role: 'hr', items: [{ to: 'hr_review', label: '다시 열기', variant: 'ghost' }] },
};
const ROLE_LABEL = { hr: 'HR 담당자', leader: '현업 리더' };

export default function WorkItemsPage() {
  const [params, setParams] = useSearchParams();
  const view = VIEWS.some((v) => v.value === params.get('view')) ? params.get('view') : 'hr-review';
  const query = useWorkItems(view);

  return (
    <div className="flex flex-col gap-4">
      <SegmentedControl
        label="업무 항목 보기"
        options={VIEWS}
        value={view}
        onChange={(v) => setParams({ view: v }, { replace: true })}
        className="self-start"
      />
      <QueryBoundary query={query}>{(data) => <WorkItems data={data} view={view} />}</QueryBoundary>
    </div>
  );
}

function WorkItems({ data, view }) {
  const navigate = useNavigate();
  const role = useUiStore((s) => s.role);
  const queryClient = useQueryClient();

  const move = useMutation({
    mutationFn: ({ id, to }) =>
      fetchJson(`/api/work-items/${encodeURIComponent(id)}/transition`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ to }),
      }),
    onSuccess: (item) => {
      toast(`「${item.subject}」 → ${item.stageLabel}`);
      queryClient.invalidateQueries({ queryKey: ['work-items'] });
      queryClient.invalidateQueries({ queryKey: ['overview'] });
    },
    onError: (e) => toast(`처리하지 못했습니다: ${e.message}`),
  });

  const summary =
    view === 'weekly'
      ? `기한 내 완료 ${data.onTime}건 / 대상 ${data.total}건`
      : `총 ${data.total}건${data.items.length < data.total ? ` 중 ${data.items.length}건 표시` : ''}`;

  return (
    <Card
      as="section"
      padded={false}
      aria-labelledby="work-items-title"
      className="overflow-hidden"
    >
      <CardHeader
        className="border-b border-outline-variant px-6 py-4"
        title={<span id="work-items-title">{data.viewLabel}</span>}
        description="AI가 초안·분석을 만든 뒤 사람이 검토·판단하는 업무입니다. 단계는 담당 역할만 바꿀 수 있습니다."
        actions={
          <span className="type-mono-sm text-on-surface-variant tabular-nums">{summary}</span>
        }
      />
      {data.items.length === 0 ? (
        <EmptyState title="해당하는 업무가 없습니다" />
      ) : (
        <TableContainer>
          <Table>
            <THead>
              <tr>
                <Th className="pl-6">미션</Th>
                <Th>대상 / 안건</Th>
                <Th>AI 생성 상태</Th>
                <Th>단계</Th>
                <Th>기한</Th>
                <Th align="right" className="pr-6">
                  처리
                </Th>
              </tr>
            </THead>
            <TBody>
              {data.items.map((it) => {
                const action = ACTIONS[it.stage];
                const allowed = role === action.role;
                return (
                  <Tr key={it.id} onActivate={() => navigate(it.path)}>
                    <Td className="pl-6 type-label-md whitespace-nowrap text-primary">
                      {it.missionLabel}
                    </Td>
                    <Td>
                      <div className="type-label-lg text-on-surface">{it.subject}</div>
                      <div className="type-body-sm text-on-surface-variant">{it.detail}</div>
                    </Td>
                    <Td>
                      <Badge tone="ai" icon={Sparkles}>
                        {it.aiStatus}
                      </Badge>
                    </Td>
                    <Td>
                      <StatusPill tone={STAGE_TONE[it.stage]}>
                        {it.stage === 'done' ? it.decisionLabel : it.stageLabel}
                      </StatusPill>
                    </Td>
                    <Td className="whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span className="type-mono-sm text-on-surface tabular-nums">
                          {formatDate(it.dueDate)}
                        </span>
                        {it.overdue && <StatusPill tone="error">기한 지남</StatusPill>}
                        {view === 'weekly' && it.stage === 'done' && (
                          <StatusPill tone={it.onTime ? 'success' : 'warning'}>
                            {it.onTime ? '기한 내 완료' : '기한 뒤 완료'}
                          </StatusPill>
                        )}
                      </div>
                      {it.completedAt && (
                        <div className="type-mono-sm text-on-surface-variant tabular-nums">
                          완료 {formatDateTime(it.completedAt)}
                        </div>
                      )}
                    </Td>
                    <Td align="right" className="pr-6">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {allowed ? (
                          action.items.map((a) => (
                            <Button
                              key={a.to}
                              size="sm"
                              variant={a.variant}
                              disabled={move.isPending}
                              onClick={(e) => {
                                e.stopPropagation();
                                move.mutate({ id: it.id, to: a.to });
                              }}
                            >
                              {a.label}
                            </Button>
                          ))
                        ) : (
                          <span className="type-body-sm text-on-surface-variant">
                            {ROLE_LABEL[action.role]} 모드에서 처리할 수 있습니다
                          </span>
                        )}
                        <Link
                          to={it.path}
                          onClick={(e) => e.stopPropagation()}
                          className="rounded-sm type-label-md whitespace-nowrap text-primary hover:underline"
                        >
                          {it.actionLabel}
                        </Link>
                      </div>
                    </Td>
                  </Tr>
                );
              })}
            </TBody>
          </Table>
        </TableContainer>
      )}
    </Card>
  );
}
