import { useMemo } from 'react';
import { BellRing } from 'lucide-react';
import { formatPercent } from '@/lib/format';
import { toast } from '@/stores/toastStore';
import { computeHires, useOnboardingStore } from '@/stores/onboardingStore';
import { Button } from '@/components/ui/Button';
import { StatusPill } from '@/components/ui/Badge';
import { Card, CardHeader, KpiCard } from '@/components/ui/Card';
import { Table, TableContainer, TBody, Td, Th, THead } from '@/components/ui/Table';
import { OnboardingBoundary } from './OnboardingBoundary';

const statusOf = (h, total) => {
  if (h.delayed) return { label: '독려 필요', tone: 'warning' };
  if (h.done / total >= 0.85) return { label: '우수', tone: 'success' };
  return { label: '정상 진행', tone: 'info' };
};

export default function NewHireProgressPage() {
  return (
    <OnboardingBoundary hrOnly>
      <NewHireProgress />
    </OnboardingBoundary>
  );
}

function NewHireProgress() {
  const hiresRaw = useOnboardingStore((s) => s.hires);
  const checklist = useOnboardingStore((s) => s.checklist);
  const hire = useOnboardingStore((s) => s.hire);
  const total = useOnboardingStore((s) => s.checklistTotal);
  const hires = useMemo(() => computeHires(hiresRaw, checklist, hire.id), [hiresRaw, checklist, hire.id]);

  const avgDone = hires.reduce((s, h) => s + h.done, 0) / hires.length;
  const delayed = hires.filter((h) => h.delayed);
  const incomplete = hires.filter((h) => h.done < total);

  const remind = () =>
    toast(`미완료 입사자 ${incomplete.length}명에게 체크리스트 리마인드를 발송했습니다.`);

  return (
    <div className="flex flex-col gap-6">
      <section aria-label="온보딩 진행 요약" className="grid grid-cols-1 items-stretch gap-4 sm:grid-cols-3">
        <KpiCard
          label="진행 중 입사자"
          value={`${hires.length}명`}
          description="2026년 11월 말~12월 입사자"
        />
        <KpiCard
          label="평균 체크리스트 완료율"
          value={formatPercent((avgDone / total) * 100, 0)}
          description={`총 ${total}개 항목 기준 평균 ${avgDone.toFixed(1)}개 완료`}
        />
        <KpiCard
          label="진행 지연 주의"
          value={`${delayed.length}명`}
          badge={delayed.length ? <StatusPill tone="warning">확인 필요</StatusPill> : null}
          description={delayed[0]?.delayed ?? '지연 중인 입사자가 없습니다'}
        />
      </section>

      <Card as="section" padded={false} aria-labelledby="progress-title" className="overflow-hidden">
        <CardHeader
          className="border-b border-outline-variant px-6 py-4"
          title={<span id="progress-title">입사자별 체크리스트 완료 현황</span>}
          actions={
            <Button size="sm" leftIcon={BellRing} onClick={remind} disabled={!incomplete.length}>
              미완료자 리마인드 발송
            </Button>
          }
        />
        <TableContainer>
          <Table>
            <THead>
              <tr>
                <Th className="pl-6">입사자 · 소속</Th>
                <Th>입사 경과</Th>
                <Th>진행률 ({total}개 기준)</Th>
                <Th>주요 미완료 항목</Th>
                <Th align="right" className="pr-6">
                  상태
                </Th>
              </tr>
            </THead>
            <TBody>
              {hires.map((h) => {
                const pct = (h.done / total) * 100;
                const st = statusOf(h, total);
                return (
                  <tr key={h.id}>
                    <Td className="pl-6">
                      <div className="type-label-lg text-on-surface">{h.name}</div>
                      <div className="type-body-sm text-on-surface-variant">{h.team}</div>
                    </Td>
                    <Td className="type-mono-sm whitespace-nowrap text-on-surface tabular-nums">
                      입사 {h.day}일차
                    </Td>
                    <Td>
                      <div className="flex items-center gap-2">
                        <div
                          role="progressbar"
                          aria-label={`${h.name} 진행률`}
                          aria-valuemin={0}
                          aria-valuemax={total}
                          aria-valuenow={h.done}
                          className="h-2 w-28 shrink-0 rounded-full bg-surface-container"
                        >
                          <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                        </div>
                        <span className="type-mono-sm whitespace-nowrap text-on-surface tabular-nums">
                          {formatPercent(pct, 0)} ({h.done}/{total})
                        </span>
                      </div>
                    </Td>
                    <Td className="type-body-sm text-on-surface-variant">
                      {h.done >= total ? '—' : h.pending}
                    </Td>
                    <Td align="right" className="pr-6">
                      <StatusPill tone={st.tone}>{st.label}</StatusPill>
                    </Td>
                  </tr>
                );
              })}
            </TBody>
          </Table>
        </TableContainer>
      </Card>
    </div>
  );
}
