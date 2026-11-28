import { clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

// type-* 타이포 유틸리티가 text-* 색상 클래스와 충돌로 제거되지 않도록 별도 그룹으로 등록
const twMerge = extendTailwindMerge({
  extend: {
    classGroups: {
      typography: [
        {
          type: [
            'display-lg',
            'display-lg-mobile',
            'headline-lg',
            'headline-md',
            'headline-sm',
            'body-lg',
            'body-md',
            'body-sm',
            'label-lg',
            'label-md',
            'label-sm',
            'mono-sm',
          ],
        },
      ],
      rounded: [{ rounded: ['base'] }],
    },
  },
});

export function cn(...inputs) {
  return twMerge(clsx(inputs));
}
