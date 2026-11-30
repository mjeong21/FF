import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { EyeOff, Plus, RefreshCw, RefreshCcwDot } from 'lucide-react';
import { sendJson, simulateAi, useOneOnOne } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { toast } from '@/stores/toastStore';
import { Button } from '@/components/ui/Button';
import { Badge, StatusPill } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { HelperText, Input, Label, Select } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Dialog';
import { QueryBoundary } from '@/components/ui/States';
import { Table, TableContainer, TBody, Td, Th, THead } from '@/components/ui/Table';
import { AiDraftPanel } from '@/components/ai/AiDraftPanel';
import { StackedBarChart } from '@/components/charts/StackedBarChart';

const ACTION_STATUS = {
  planned: { label: '진행 예정', tone: 'neutral' },
  doing: { label: '진행 중', tone: 'warning' },
  done: { label: '완료', tone: 'success' },
};
const statusKey = (s) =>
  Object.keys(ACTION_STATUS).find((k) => ACTION_STATUS[k].label === s.label) ?? 'planned';

const actionSchema = z.object({
  title: z.string().trim().min(4, '개선 과제를 4자 이상 입력하세요.').max(80, '80자 이내로 입력하세요.'),
  owner: z.string().min(1, '담당 리더를 선택하세요.'),
  due: z.string().min(1, '기한을 선택하세요.'),
});

export default function OneOnOnePage() {
  const query = useOneOnOne();
  return <QueryBoundary query={query}>{(data) => <OneOnOne data={data} />}</QueryBoundary>;
}

function OneOnOne({ data }) {
  const [sync, setSync] = useState(data.sync);
  const [syncing, setSyncing] = useState(false);
  const [selectedId, setSelectedId] = useState(data.records[0].id);
  const [actions, setActions] = useState(data.actions);
  const [dialogOpen, setDialogOpen] = useState(false);
  const selected = data.records.find((r) => r.id === selectedId);

  const setActionStatus = async (id, status) => {
    try {
      const saved = await sendJson('PATCH', `/api/one-on-one/actions/${encodeURIComponent(id)}`, {
        status,
      });
      setActions((list) => list.map((x) => (x.id === id ? saved : x)));
    } catch (e) {
      toast(`상태를 저장하지 못했습니다: ${e.message}`);
    }
  };

  const resync = async () => {
    setSyncing(true);
    await simulateAi(1500);
    try {
      const r = await sendJson('POST', '/api/one-on-one/sync');
      setSync(r.sync);
      toast(`Notion 면담 기록 ${r.sync.count}건을 재동기화하고 분석을 갱신했습니다.`);
    } catch (e) {
      toast(`동기화 시각을 저장하지 못했습니다: ${e.message}`);
    }
    setSyncing(false);
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Notion 동기화 상태 */}
      <Card
        as="section"
        aria-label="Notion 데이터 연동 상태"
        className="flex flex-wrap items-center justify-between gap-4 px-6 py-4"
      >
        <div className="flex flex-wrap items-center gap-4">
          <StatusPill tone={sync.healthy ? 'success' : 'error'} icon={RefreshCcwDot}>
            {sync.healthy ? 'Notion DB 연동 정상' : 'Notion DB 연동 오류'}
          </StatusPill>
          <div>
            <div className="type-label-lg text-on-surface">
              {sync.source} ({sync.window} · <span className="tabular-nums">{sync.count}</span>건 동기화)
            </div>
            <div className="type-mono-sm text-on-surface-variant tabular-nums">
              마지막 동기화: {formatDateTime(sync.lastSyncedAt)}
            </div>
          </div>
        </div>
        <Button variant="secondary" leftIcon={RefreshCw} loading={syncing} onClick={resync}>
          {syncing ? '동기화 중…' : 'Notion 재동기화 및 분석'}
        </Button>
      </Card>

      {/* 키워드 + 팀별 차트 */}
      <div className="grid grid-cols-1 items-stretch gap-6 xl:grid-cols-12">
        <AiDraftPanel
          className="xl:col-span-5"
          title="주요 키워드 및 반복 이슈"
          kind="analysis"
          source={`Notion 면담 ${sync.count}건`}
          generatedAt={formatDateTime(data.keywords.generatedAt)}
        >
          <ul className="flex flex-wrap gap-1" aria-label="반복 키워드 (언급 횟수 순)">
            {data.keywords.items.map((k, i) => (
              <li
                key={k.label}
                className={cn(
                  'inline-flex h-8 items-center gap-1.5 rounded-full border px-3 type-label-md',
                  i === 0
                    ? 'border-ai/30 bg-surface-container-lowest text-on-ai-container'
                    : 'border-outline-variant bg-surface-container-lowest text-on-surface',
                )}
              >
                {k.label}
                <span className="type-mono-sm text-on-surface-variant tabular-nums">{k.count}회</span>
              </li>
            ))}
          </ul>
          <p className="type-body-sm text-pretty text-on-surface-variant">근거: {data.keywords.evidence}</p>
        </AiDraftPanel>

        <Card className="flex h-full flex-col gap-4 xl:col-span-7">
          <CardHeader
            title="팀별 반복 이슈 비교 (최근 30일)"
            description="면담 기록에서 분류된 이슈 유형별 언급 비율"
          >
            <Badge tone="ai">AI 분류</Badge>
          </CardHeader>
          <StackedBarChart
            caption="팀별 이슈 유형 구성비"
            series={data.teamIssues.series}
            rows={data.teamIssues.rows}
          />
        </Card>
      </div>

      {/* 면담 목록 + 상세 */}
      <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
        <Card as="section" padded={false} aria-labelledby="records-title" className="overflow-hidden xl:col-span-5">
          <CardHeader
            className="border-b border-outline-variant p-4"
            title={<span id="records-title">최근 면담 기록 (Notion 연동)</span>}
            actions={<span className="type-mono-sm text-on-surface-variant tabular-nums">{sync.count}건</span>}
          />
          <ul className="divide-y divide-outline-variant">
            {data.records.map((r) => {
              const active = r.id === selectedId;
              return (
                <li key={r.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedId(r.id)}
                    className={cn(
                      'flex w-full items-center justify-between gap-2 p-4 text-left transition-state',
                      active ? 'bg-primary-tint/60' : 'hover:bg-surface-container-low',
                    )}
                  >
                    <span className="min-w-0">
                      <span className="block type-label-lg text-on-surface">{r.title}</span>
                      <span className="block type-body-sm text-on-surface-variant tabular-nums">
                        {formatDate(r.date)} · 주요 태그: {r.tags.join(', ')}
                      </span>
                    </span>
                    <StatusPill tone={r.status.tone}>{r.status.label}</StatusPill>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>

        <section aria-label="면담 상세 및 후속 조치" className="flex flex-col gap-4 xl:col-span-7">
          <Card className="flex flex-col gap-3">
            <CardHeader title={`선택된 면담 기록 요약 (#${selected.id.split('-')[1]})`}>
              <Badge tone="neutral" icon={EyeOff}>
                개인 식별 비식별화
              </Badge>
            </CardHeader>
            <p className="type-body-sm text-on-surface-variant">
              {selected.title} · <span className="tabular-nums">{formatDate(selected.date)}</span> · Notion 원문
              기록
            </p>
            <p className="type-body-md text-on-surface">{selected.summary}</p>
          </Card>

          <AiDraftPanel
            title="AI 차기 면담 질문 추천"
            kind="draft"
            headingAs="h3"
            generatedAt={formatDateTime(selected.generatedAt)}
          >
            <ul className="flex flex-col gap-1">
              {selected.aiQuestions.map((q) => (
                <li
                  key={q}
                  className="rounded-base border border-outline-variant bg-surface-container-lowest p-3 type-body-sm text-on-surface"
                >
                  “{q}”
                </li>
              ))}
            </ul>
          </AiDraftPanel>

          <Card padded={false} className="overflow-hidden">
            <CardHeader
              as="h3"
              className="border-b border-outline-variant px-6 py-4"
              title="개선 과제 및 후속 조치 관리"
              actions={
                <Button size="sm" leftIcon={Plus} onClick={() => setDialogOpen(true)}>
                  새 후속 조치 등록
                </Button>
              }
            />
            <TableContainer>
              <Table>
                <THead>
                  <tr>
                    <Th className="pl-6">개선 과제</Th>
                    <Th>담당 리더</Th>
                    <Th>기한</Th>
                    <Th className="pr-6">상태</Th>
                  </tr>
                </THead>
                <TBody>
                  {actions.map((a) => (
                    <tr key={a.id}>
                      <Td className="pl-6 type-body-sm text-on-surface">{a.title}</Td>
                      <Td className="type-body-sm whitespace-nowrap text-on-surface-variant">{a.owner}</Td>
                      <Td className="type-body-sm whitespace-nowrap text-on-surface-variant tabular-nums">
                        {formatDate(a.due)}
                      </Td>
                      <Td className="pr-6">
                        <div className="flex items-center gap-2">
                          <StatusPill tone={a.status.tone}>{a.status.label}</StatusPill>
                          <Select
                            size="sm"
                            aria-label={`${a.title} 상태 변경`}
                            value={statusKey(a.status)}
                            onChange={(e) => setActionStatus(a.id, e.target.value)}
                          >
                            {Object.entries(ACTION_STATUS).map(([k, v]) => (
                              <option key={k} value={k}>
                                {v.label}
                              </option>
                            ))}
                          </Select>
                        </div>
                      </Td>
                    </tr>
                  ))}
                </TBody>
              </Table>
            </TableContainer>
          </Card>
        </section>
      </div>

      <NewActionDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        leaders={data.leaders}
        source={selected.title}
        onSubmit={async (values) => {
          try {
            const saved = await sendJson('POST', '/api/one-on-one/actions', {
              ...values,
              recordId: selected.id,
            });
            setActions((list) => [...list, saved]);
            setDialogOpen(false);
            toast(`후속 조치를 등록하고 ${values.owner}에게 공유했습니다.`);
          } catch (e) {
            toast(`후속 조치를 등록하지 못했습니다: ${e.message}`);
          }
        }}
      />
    </div>
  );
}

function NewActionDialog({ open, onOpenChange, leaders, source, onSubmit }) {
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(actionSchema),
    defaultValues: { title: '', owner: '', due: '' },
  });

  const close = (o) => {
    if (!o) reset();
    onOpenChange(o);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={close}
      title="새 후속 조치 등록"
      description={`연결된 면담: ${source}`}
      footer={
        <>
          <Button variant="secondary" onClick={() => close(false)}>
            취소
          </Button>
          <Button type="submit" form="new-action-form">
            개선 과제 등록
          </Button>
        </>
      }
    >
      <form
        id="new-action-form"
        noValidate
        className="flex flex-col gap-4"
        onSubmit={handleSubmit((v) => {
          onSubmit(v);
          reset();
        })}
      >
        <div>
          <Label htmlFor="action-title" required>
            개선 과제
          </Label>
          <Input
            id="action-title"
            placeholder="예: QA 요청 SLA 및 담당자 지정 규칙 수립"
            aria-required
            aria-invalid={!!errors.title}
            aria-describedby={errors.title ? 'action-title-err' : undefined}
            {...register('title')}
          />
          {errors.title && (
            <HelperText error id="action-title-err">
              {errors.title.message}
            </HelperText>
          )}
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="action-owner" required>
              담당 리더
            </Label>
            <Select
              id="action-owner"
              aria-required
              aria-invalid={!!errors.owner}
              aria-describedby={errors.owner ? 'action-owner-err' : undefined}
              {...register('owner')}
            >
              <option value="">선택하세요</option>
              {leaders.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </Select>
            {errors.owner && (
              <HelperText error id="action-owner-err">
                {errors.owner.message}
              </HelperText>
            )}
          </div>
          <div>
            <Label htmlFor="action-due" required>
              기한
            </Label>
            <Input
              id="action-due"
              type="date"
              aria-required
              aria-invalid={!!errors.due}
              aria-describedby={errors.due ? 'action-due-err' : undefined}
              {...register('due')}
            />
            {errors.due && (
              <HelperText error id="action-due-err">
                {errors.due.message}
              </HelperText>
            )}
          </div>
        </div>
      </form>
    </Dialog>
  );
}
