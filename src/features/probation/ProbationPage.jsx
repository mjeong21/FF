import { useEffect, useState } from 'react';
import { ClipboardList, Sparkles } from 'lucide-react';
import { simulateAi, useProbation } from '@/lib/api';
import { formatDate, formatDateTime } from '@/lib/format';
import { cn } from '@/lib/cn';
import { useUiStore } from '@/stores/uiStore';
import { toast } from '@/stores/toastStore';
import { Button } from '@/components/ui/Button';
import { Badge, StatusPill } from '@/components/ui/Badge';
import { Card, CardHeader } from '@/components/ui/Card';
import { Label, Select, Textarea, Input } from '@/components/ui/Field';
import { Dialog } from '@/components/ui/Dialog';
import { EmptyState, QueryBoundary } from '@/components/ui/States';
import { Table, TableContainer, TBody, Td, Th, THead } from '@/components/ui/Table';
import { AiDraftPanel } from '@/components/ai/AiDraftPanel';
import { ConfirmedMeta, HumanReviewPanel } from '@/components/ai/HumanReviewPanel';

export default function ProbationPage() {
  const query = useProbation();
  return <QueryBoundary query={query}>{(data) => <Probation data={data} />}</QueryBoundary>;
}

function Probation({ data }) {
  const [targets, setTargets] = useState(data.targets);
  const [position, setPosition] = useState('all');
  const [selectedId, setSelectedId] = useState(data.targets[0].id);

  const visible = position === 'all' ? targets : targets.filter((t) => t.position === position);
  const selected = targets.find((t) => t.id === selectedId);
  const pastRecord = data.pastRecords.find((r) => r.position === selected?.position);

  const update = (id, patch) =>
    setTargets((list) => list.map((t) => (t.id === id ? { ...t, ...patch } : t)));

  return (
    <div className="grid grid-cols-1 items-start gap-6 xl:grid-cols-12">
      {/* 평가 대상자 */}
      <Card as="section" aria-labelledby="targets-title" className="flex flex-col gap-4 p-4 xl:col-span-4">
        <div className="flex items-center justify-between gap-2">
          <h2 id="targets-title" className="type-headline-sm text-on-surface">
            평가 대상자 ({targets.length}명)
          </h2>
          <Select
            size="sm"
            aria-label="포지션 필터"
            value={position}
            onChange={(e) => setPosition(e.target.value)}
          >
            <option value="all">전체 포지션</option>
            {data.positions.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </Select>
        </div>

        <ul className="flex flex-col gap-1">
          {visible.length === 0 && (
            <li>
              <EmptyState title="해당 포지션의 평가 대상자가 없습니다" className="py-6" />
            </li>
          )}
          {visible.map((t) => {
            const active = t.id === selectedId;
            return (
              <li key={t.id}>
                <button
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedId(t.id)}
                  className={cn(
                    'flex w-full items-center justify-between gap-2 rounded-base border p-3 text-left transition-state',
                    active
                      ? 'border-primary bg-primary-tint'
                      : 'border-outline-variant bg-surface-container-low hover:border-primary',
                  )}
                >
                  <span className="min-w-0">
                    <span className="block type-label-lg text-on-surface">
                      {t.name} · {t.position}
                    </span>
                    <span className="block type-body-sm text-on-surface-variant tabular-nums">
                      입사 {formatDate(t.joinedAt)} · {t.dday}
                    </span>
                  </span>
                  <StatusPill tone={t.status.tone}>{t.status.label}</StatusPill>
                </button>
              </li>
            );
          })}
        </ul>

        {pastRecord && (
          <div className="flex flex-col gap-1 border-t border-outline-variant pt-3">
            <h3 className="type-label-md text-on-surface-variant">과거 유사 포지션 평가 기록 (참고)</h3>
            <div className="flex flex-col gap-1 rounded-base border border-outline-variant bg-surface-container-low p-3">
              <div className="type-label-md text-on-surface">{pastRecord.title}</div>
              <p className="type-body-sm text-on-surface-variant">{pastRecord.summary}</p>
            </div>
          </div>
        )}
      </Card>

      {/* 상세 */}
      <section aria-label="수습평가 상세 및 최종 판단" className="flex flex-col gap-4 xl:col-span-8">
        {selected && (
          <TargetDetail key={selected.id} target={selected} onUpdate={(p) => update(selected.id, p)} />
        )}
      </section>
    </div>
  );
}

function TargetDetail({ target: t, onUpdate }) {
  const role = useUiStore((s) => s.role);
  const [regenerating, setRegenerating] = useState(false);
  const [criteriaOpen, setCriteriaOpen] = useState(false);
  const [leaderNote, setLeaderNote] = useState(t.decision.note);
  const responsesDone = t.responses.done === t.responses.total;
  const decided = t.decision.status !== 'pending';
  const leaderEditable = role === 'leader' && !!t.results && !decided;

  const regenerate = async () => {
    setRegenerating(true);
    await simulateAi(1400);
    onUpdate({
      criteria: { ...t.criteria, generatedAt: new Date().toISOString(), confirmed: false },
      status: { label: '기준 확정 대기', tone: 'warning' },
    });
    setRegenerating(false);
    toast('새 평가 질문 초안을 생성했습니다. 평가 기준을 검토 후 확정해 주세요.');
  };

  const decide = (status) => {
    const decision = {
      status,
      note: leaderNote,
      decidedBy: t.leaderName,
      decidedAt: new Date().toISOString(),
    };
    onUpdate({
      decision,
      status:
        status === 'approved'
          ? { label: '전환 확정', tone: 'success' }
          : { label: '수습 연장', tone: 'warning' },
    });
    toast(
      status === 'approved'
        ? `${t.name}님의 정규직 전환을 최종 승인했습니다.`
        : `${t.name}님의 수습 기간 연장을 결정했습니다.`,
    );
  };

  return (
    <>
      {/* 대상자 요약 */}
      <Card className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="mb-1 flex flex-wrap items-center gap-2">
            <h2 className="type-headline-md text-on-surface">
              {t.name} · {t.position} (수습 3개월 차)
            </h2>
            <StatusPill tone={responsesDone ? 'success' : 'warning'}>
              평가 응답 {t.responses.done}/{t.responses.total} 완료
            </StatusPill>
          </div>
          <p className="type-body-sm text-on-surface-variant tabular-nums">
            소속: {t.team} · 평가자: {t.evaluators} · 입사일: {formatDate(t.joinedAt)}
          </p>
        </div>
        <Button
          variant="ai"
          leftIcon={Sparkles}
          loading={regenerating}
          disabled={!!t.results || role !== 'hr'}
          onClick={regenerate}
          title={t.results ? '평가 응답이 수집된 이후에는 질문을 재생성할 수 없습니다.' : undefined}
        >
          {regenerating ? '생성 중…' : 'AI 평가 질문 재생성'}
        </Button>
      </Card>

      {/* AI 평가 항목 초안 */}
      <AiDraftPanel
        title="AI 평가 항목 및 질문 초안"
        kind="draft"
        headingAs="h3"
        source={`${t.position} 과거 평가 기록 기반`}
        generatedAt={formatDateTime(t.criteria.generatedAt)}
        actions={
          t.criteria.confirmed ? (
            <>
              <StatusPill tone="success">HR 확정 완료</StatusPill>
              <Button variant="ghost" size="sm" onClick={() => setCriteriaOpen(true)}>
                확정본 보기
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              disabled={role !== 'hr'}
              onClick={() => setCriteriaOpen(true)}
            >
              평가 기준 수정 및 확정
            </Button>
          )
        }
      >
        <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {t.criteria.items.map((c, i) => (
            <div
              key={c.title}
              className="rounded-base border border-outline-variant bg-surface-container-lowest p-3"
            >
              <div className="mb-1 type-label-md text-primary">
                {i + 1}. {c.title}
              </div>
              <p className="type-body-sm text-on-surface">{c.question}</p>
            </div>
          ))}
        </div>
      </AiDraftPanel>

      {/* 평가 결과 */}
      {t.results ? (
        <>
          <AiDraftPanel
            title="평가 결과 AI 종합 요약"
            kind="analysis"
            headingAs="h3"
            source={`리더·동료 응답 ${t.responses.done}건 취합`}
            generatedAt={formatDateTime(t.results.generatedAt)}
            aside={
              <span className="type-mono-sm text-primary tabular-nums">
                평균 {t.results.average.toFixed(1)} / 5.0
              </span>
            }
          >
            <p className="type-body-md text-on-surface">{t.results.summary}</p>
          </AiDraftPanel>

          <Card padded={false} className="overflow-hidden">
            <CardHeader
              as="h3"
              className="border-b border-outline-variant px-6 py-4"
              title="평가 결과 취합"
              description="리더·동료가 직접 입력한 점수와 코멘트입니다."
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
                  {t.results.rows.map((r) => (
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
      ) : (
        <Card>
          <EmptyState
            icon={ClipboardList}
            title="평가 응답 수집 전입니다"
            description="평가 기준이 확정되면 리더·동료에게 평가 요청이 발송되고, 응답이 모이면 AI 요약이 생성됩니다."
          />
        </Card>
      )}

      {/* 리더 최종 판단 */}
      <HumanReviewPanel
        title="현업 리더 최종 판단"
        role="leader"
        owner={`${t.leaderName} · HR 공동 열람`}
        status={
          decided ? (
            <StatusPill tone={t.decision.status === 'approved' ? 'success' : 'warning'}>
              {t.decision.status === 'approved' ? '전환 승인 완료' : '수습 연장'}
            </StatusPill>
          ) : (
            <StatusPill tone="info">리더 판단 대기</StatusPill>
          )
        }
        locked={role !== 'leader' && !!t.results && !decided}
        footer={
          leaderEditable && (
            <>
              <Button variant="secondary" onClick={() => decide('extended')}>
                수습 연장
              </Button>
              <Button onClick={() => decide('approved')} disabled={!leaderNote.trim()}>
                정규직 전환 최종 승인
              </Button>
            </>
          )
        }
      >
        <div>
          <Label htmlFor={`leader-${t.id}`} className="sr-only">
            리더 최종 의견
          </Label>
          <Textarea
            id={`leader-${t.id}`}
            rows={2}
            className="type-body-sm"
            value={leaderNote}
            disabled={!leaderEditable}
            placeholder={
              t.results ? '전환 여부와 판단 근거를 입력하세요.' : '평가 결과가 취합되면 입력할 수 있습니다.'
            }
            onChange={(e) => setLeaderNote(e.target.value)}
          />
        </div>
        {decided && (
          <ConfirmedMeta by={t.decision.decidedBy} at={formatDateTime(t.decision.decidedAt)} />
        )}
      </HumanReviewPanel>

      <CriteriaDialog
        open={criteriaOpen}
        onOpenChange={setCriteriaOpen}
        target={t}
        readOnly={t.criteria.confirmed}
        onConfirm={(items) => {
          onUpdate({
            criteria: { ...t.criteria, items, confirmed: true },
            status: t.results ? t.status : { label: '평가 진행 중', tone: 'info' },
          });
          setCriteriaOpen(false);
          toast('평가 기준을 확정하고 평가자에게 요청을 발송했습니다.');
        }}
      />
    </>
  );
}

/** HR 검토 영역 — AI 초안을 사람이 수정·확정하는 별도 표면 */
function CriteriaDialog({ open, onOpenChange, target, readOnly, onConfirm }) {
  const [items, setItems] = useState(target.criteria.items);

  // 열 때마다 현재 저장본으로 초기화 (취소한 편집 내용 폐기)
  useEffect(() => {
    if (open) setItems(target.criteria.items);
  }, [open, target.criteria.items]);

  const setItem = (i, patch) =>
    setItems((list) => list.map((it, idx) => (idx === i ? { ...it, ...patch } : it)));

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      size="lg"
      title={readOnly ? '확정된 평가 기준' : '평가 기준 수정 및 확정'}
      description={`${target.name} · ${target.position} — AI 초안을 바탕으로 HR 담당자가 확정합니다.`}
      footer={
        readOnly ? (
          <Button variant="secondary" onClick={() => onOpenChange(false)}>
            닫기
          </Button>
        ) : (
          <>
            <Button variant="secondary" onClick={() => onOpenChange(false)}>
              취소
            </Button>
            <Button
              disabled={items.some((i) => !i.title.trim() || !i.question.trim())}
              onClick={() => onConfirm(items)}
            >
              평가 기준 확정 및 평가 요청
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-4">
        <Badge tone="neutral">HR 담당자 검토</Badge>
        {items.map((it, i) => (
          <fieldset key={i} className="flex flex-col gap-2 rounded-base border border-outline-variant p-4">
            <legend className="px-1 type-label-md text-on-surface-variant">평가 항목 {i + 1}</legend>
            <div>
              <Label htmlFor={`crit-title-${i}`}>항목명</Label>
              <Input
                id={`crit-title-${i}`}
                value={it.title}
                disabled={readOnly}
                onChange={(e) => setItem(i, { title: e.target.value })}
              />
            </div>
            <div>
              <Label htmlFor={`crit-q-${i}`}>평가 질문</Label>
              <Textarea
                id={`crit-q-${i}`}
                rows={2}
                value={it.question}
                disabled={readOnly}
                onChange={(e) => setItem(i, { question: e.target.value })}
              />
            </div>
          </fieldset>
        ))}
      </div>
    </Dialog>
  );
}
