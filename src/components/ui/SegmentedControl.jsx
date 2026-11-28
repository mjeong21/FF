import { cn } from '@/lib/cn';

/**
 * 세그먼트 토글 (radiogroup, 좌/우 화살표 이동)
 * @param {{ options: {value:string,label:string}[], value: string, onChange: (v:string)=>void, label: string, className?: string }} props
 */
export function SegmentedControl({ options, value, onChange, label, className }) {
  const onKeyDown = (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    e.preventDefault();
    const idx = options.findIndex((o) => o.value === value);
    const next = (idx + (e.key === 'ArrowRight' ? 1 : -1) + options.length) % options.length;
    onChange(options[next].value);
    e.currentTarget.querySelectorAll('button')[next]?.focus();
  };
  return (
    <div
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={cn(
        'inline-flex items-center rounded-base border border-outline-variant bg-surface-container-low p-0.5',
        className,
      )}
    >
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(o.value)}
            className={cn(
              'h-7 rounded-sm px-2.5 type-label-md transition-state',
              active
                ? 'bg-surface-container-lowest text-primary shadow-sm'
                : 'text-on-surface-variant hover:text-on-surface',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
