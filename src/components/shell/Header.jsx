import { Link } from 'react-router';
import { ArrowLeft, Menu, Moon, ShieldCheck, Sun } from 'lucide-react';
import { IconButton } from '@/components/ui/Button';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { PrivacyChip } from '@/components/ai/PrivacyNotice';
import { useUiStore } from '@/stores/uiStore';
import { ROLE_SCOPES } from '@/lib/constants';

/**
 * @param {{ title: string, description?: string, privacy?: string,
 *   back?: { to: string, label: string }, scope?: string, roleScope?: 'work'|'onboarding' }} props
 * back: 하위 화면의 상위 이동 링크 (예: ← 온보딩 / 타이틀)
 * scope: 전용 화면 표시 칩 (예: 'HR 담당자 전용') — privacy 칩 대신 표시
 * roleScope: 역할 전환 칩 종류 ('work' | 'onboarding'), 미지정 시 칩 숨김
 */
export function Header({ title, description, privacy, back, scope, roleScope }) {
  const roleConfig = ROLE_SCOPES[roleScope];
  const role = useUiStore((s) => (roleConfig ? s[roleConfig.stateKey] : null));
  const setRole = useUiStore((s) => (roleConfig ? s[roleConfig.setterKey] : null));
  const roleOptions = roleConfig
    ? Object.entries(roleConfig.roles).map(([value, r]) => ({ value, label: r.label }))
    : [];
  const theme = useUiStore((s) => s.theme);
  const toggleTheme = useUiStore((s) => s.toggleTheme);
  const setSidebarOpen = useUiStore((s) => s.setSidebarOpen);

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-4 border-b border-outline-variant bg-surface-container-lowest px-6">
      <div className="flex min-w-0 items-center gap-2">
        <IconButton
          icon={Menu}
          label="메뉴 열기"
          className="-ml-2 lg:hidden"
          onClick={() => setSidebarOpen(true)}
        />
        {back && (
          <>
            <Link
              to={back.to}
              className="inline-flex shrink-0 items-center gap-1 rounded-sm type-label-md text-on-surface-variant transition-state hover:text-primary"
            >
              <ArrowLeft size={18} strokeWidth={1.75} aria-hidden />
              {back.label}
            </Link>
            <span className="text-outline-variant" aria-hidden>
              /
            </span>
          </>
        )}
        <h1 className="truncate type-headline-md text-on-surface">{title}</h1>
        {description && (
          <>
            <span className="hidden text-outline-variant xl:inline" aria-hidden>
              /
            </span>
            <span className="hidden truncate type-body-sm text-on-surface-variant xl:inline">
              {description}
            </span>
          </>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {scope ? (
          <span className="hidden h-7 items-center gap-1.5 rounded-full bg-primary-tint px-2.5 type-label-md text-on-primary-tint md:inline-flex">
            <ShieldCheck size={14} strokeWidth={1.75} aria-hidden />
            {scope}
          </span>
        ) : (
          privacy && (
            <span className="hidden md:inline-flex">
              <PrivacyChip label={privacy} />
            </span>
          )
        )}
        {roleConfig && (
          <SegmentedControl label="역할 전환" options={roleOptions} value={role} onChange={setRole} />
        )}
        <IconButton
          icon={theme === 'dark' ? Sun : Moon}
          label={theme === 'dark' ? '라이트 모드로 전환' : '다크 모드로 전환'}
          size="sm"
          onClick={toggleTheme}
        />
      </div>
    </header>
  );
}
