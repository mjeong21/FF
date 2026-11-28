import { useState } from 'react';
import { cn } from '@/lib/cn';
import { formatPercent } from '@/lib/format';
import { Tooltip } from '@/components/ui/Tooltip';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { Table, TableContainer, TBody, Td, Th, THead } from '@/components/ui/Table';

/** 카테고리 순서 고정 (validate_palette.js 통과 팔레트, index.css --chart-*) */
const SERIES_COLORS = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3'];

/**
 * 100% 가로 누적 막대 — 행별 구성비 비교
 * @param {{
 *   series: { key: string, label: string }[],
 *   rows: { label: string, meta?: string, values: Record<string, number> }[],
 *   unit?: string, caption: string
 * }} props
 */
export function StackedBarChart({ series, rows, unit = '회', caption }) {
  const [view, setView] = useState('chart');

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <ul className="flex flex-wrap items-center gap-4" aria-label="범례">
          {series.map((s, i) => (
            <li key={s.key} className="inline-flex items-center gap-1.5 type-label-sm text-on-surface-variant">
              <span className={cn('size-2.5 rounded-[3px]', SERIES_COLORS[i])} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
        <SegmentedControl
          label="보기 방식"
          value={view}
          onChange={setView}
          options={[
            { value: 'chart', label: '차트' },
            { value: 'table', label: '표' },
          ]}
        />
      </div>

      {view === 'chart' ? (
        <figure className="flex flex-col gap-4" aria-label={caption}>
          {rows.map((row) => {
            const total = series.reduce((sum, s) => sum + (row.values[s.key] ?? 0), 0);
            const visible = series
              .map((s, i) => ({ ...s, i, v: row.values[s.key] ?? 0 }))
              .filter((s) => s.v > 0);
            return (
              <div key={row.label} className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2 type-label-md text-on-surface">
                  <span>{row.label}</span>
                  <span className="type-mono-sm text-on-surface-variant tabular-nums">
                    {row.meta ?? `총 ${total}${unit}`}
                  </span>
                </div>
                <div className="flex h-5 w-full gap-0.5">
                  {visible.map((s, idx) => {
                    const pct = total ? (s.v / total) * 100 : 0;
                    return (
                      <Tooltip
                        key={s.key}
                        content={`${row.label} · ${s.label}: ${s.v}${unit} (${formatPercent(pct, 0)})`}
                      >
                        <span
                          tabIndex={0}
                          aria-label={`${s.label} ${s.v}${unit}, ${formatPercent(pct, 0)}`}
                          style={{ width: `${pct}%` }}
                          className={cn(
                            'h-full min-w-1 transition-state hover:opacity-85 focus-visible:opacity-85',
                            SERIES_COLORS[s.i],
                            idx === 0 && 'rounded-l-[4px]',
                            idx === visible.length - 1 && 'rounded-r-[4px]',
                          )}
                        />
                      </Tooltip>
                    );
                  })}
                </div>
              </div>
            );
          })}
          <figcaption className="sr-only">{caption}</figcaption>
        </figure>
      ) : (
        <TableContainer className="rounded-base border border-outline-variant">
          <Table>
            <caption className="sr-only">{caption}</caption>
            <THead>
              <tr>
                <Th>구분</Th>
                {series.map((s) => (
                  <Th key={s.key} align="right">
                    {s.label}
                  </Th>
                ))}
                <Th align="right">합계</Th>
              </tr>
            </THead>
            <TBody>
              {rows.map((row) => {
                const total = series.reduce((sum, s) => sum + (row.values[s.key] ?? 0), 0);
                return (
                  <tr key={row.label}>
                    <Td className="type-label-md">{row.label}</Td>
                    {series.map((s) => (
                      <Td key={s.key} align="right" className="tabular-nums">
                        {row.values[s.key] ?? 0}
                        {unit}
                      </Td>
                    ))}
                    <Td align="right" className="tabular-nums">
                      {total}
                      {unit}
                    </Td>
                  </tr>
                );
              })}
            </TBody>
          </Table>
        </TableContainer>
      )}
    </div>
  );
}
