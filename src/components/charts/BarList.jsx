import { Tooltip } from '@/components/ui/Tooltip';
import { formatPercent } from '@/lib/format';

/**
 * 단일 시리즈 가로 막대 목록 — 항목별 크기 비교 (직접 라벨 + 호버 툴팁)
 * @param {{ items: { label: string, count: number }[], unit?: string, caption: string }} props
 */
export function BarList({ items, unit = '건', caption }) {
  const total = items.reduce((s, i) => s + i.count, 0);

  return (
    <figure className="flex flex-col gap-3" aria-label={caption}>
      {items.map((item) => {
        const pct = total ? (item.count / total) * 100 : 0;
        const text = `${formatPercent(pct, 0)} (${item.count}${unit})`;
        return (
          <Tooltip key={item.label} content={`${item.label}: ${text}`}>
            <div
              tabIndex={0}
              className="flex flex-col gap-1.5 rounded-sm outline-offset-4 transition-state"
            >
              <div className="flex items-center justify-between gap-2 type-label-md text-on-surface">
                <span>{item.label}</span>
                <span className="type-mono-sm text-on-surface-variant tabular-nums">{text}</span>
              </div>
              <div className="h-2.5 w-full rounded-[4px] bg-surface-container">
                <div
                  className="h-full rounded-[4px] bg-chart-1"
                  style={{ width: `${pct}%` }}
                />
              </div>
            </div>
          </Tooltip>
        );
      })}
      <figcaption className="sr-only">{caption}</figcaption>
    </figure>
  );
}
