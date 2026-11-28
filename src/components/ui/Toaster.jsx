import { X } from 'lucide-react';
import { useToastStore } from '@/stores/toastStore';

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed right-6 bottom-6 z-50 flex flex-col items-end gap-2"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role="status"
          className="pointer-events-auto flex max-w-sm items-center gap-3 rounded-base bg-inverse-surface py-2 pr-2 pl-4 type-body-md text-inverse-on-surface shadow-sm animate-surface-enter"
        >
          <span>{t.message}</span>
          <button
            type="button"
            aria-label="알림 닫기"
            onClick={() => dismiss(t.id)}
            className="inline-flex size-8 items-center justify-center rounded-sm opacity-80 transition-state hover:opacity-100"
          >
            <X size={16} strokeWidth={1.75} aria-hidden />
          </button>
        </div>
      ))}
    </div>
  );
}
