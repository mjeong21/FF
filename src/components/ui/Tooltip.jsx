import * as RT from '@radix-ui/react-tooltip';

export const TooltipProvider = RT.Provider;

export function Tooltip({ content, children, side = 'top' }) {
  return (
    <RT.Root delayDuration={150}>
      <RT.Trigger asChild>{children}</RT.Trigger>
      <RT.Portal>
        <RT.Content
          side={side}
          sideOffset={6}
          className="z-50 max-w-xs rounded-base bg-inverse-surface px-3 py-2 type-label-sm text-inverse-on-surface shadow-sm"
        >
          {content}
        </RT.Content>
      </RT.Portal>
    </RT.Root>
  );
}
