import { forwardRef } from 'react';
import { cn } from '@/lib/cn';

/** 네이티브 체크박스 + 토큰 색 (accent-primary) */
export const Checkbox = forwardRef(function Checkbox({ className, ...props }, ref) {
  return (
    <input
      ref={ref}
      type="checkbox"
      className={cn(
        'size-4 shrink-0 cursor-pointer rounded-sm border-outline accent-primary',
        className,
      )}
      {...props}
    />
  );
});
