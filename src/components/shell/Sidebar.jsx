import { NavLink } from 'react-router';
import {
  ClipboardCheck,
  IdCard,
  LayoutDashboard,
  LogOut,
  MessagesSquare,
  Network,
  UserSearch,
} from 'lucide-react';
import { cn } from '@/lib/cn';

const NAV = [
  { to: '/', label: 'Overview', sub: '운영 현황', icon: LayoutDashboard, end: true },
  { to: '/recruiting', label: '채용', sub: 'Recruiting', icon: UserSearch },
  { to: '/onboarding', label: '온보딩', sub: 'Onboarding', icon: IdCard },
  { to: '/probation', label: '수습평가', sub: 'Probation Review', icon: ClipboardCheck },
  { to: '/one-on-one', label: '원온원', sub: '1:1 Meeting', icon: MessagesSquare },
  { to: '/offboarding', label: '오프보딩', sub: 'Offboarding', icon: LogOut },
];

export function Sidebar({ onNavigate }) {
  return (
    <aside className="flex h-full w-60 shrink-0 flex-col justify-between border-r border-outline-variant bg-surface-container-lowest">
      <div className="flex flex-col">
        <NavLink
          to="/"
          onClick={onNavigate}
          className="flex h-16 items-center gap-2 border-b border-outline-variant px-4 transition-state hover:bg-surface-container-low"
        >
          <span className="flex size-8 shrink-0 items-center justify-center rounded-base bg-primary text-on-primary">
            <Network size={18} strokeWidth={1.75} aria-hidden />
          </span>
          <span className="min-w-0">
            <span className="block type-headline-sm text-on-surface">HR AI Workspace</span>
            <span className="block type-label-sm text-on-surface-variant">People Operations</span>
          </span>
        </NavLink>

        <nav aria-label="주 메뉴" className="flex flex-col gap-1 p-3">
          <span className="mt-2 mb-2 px-3 type-label-sm text-on-surface-variant uppercase">
            Workspace
          </span>
          {NAV.map(({ to, label, sub, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onNavigate}
              className={({ isActive }) =>
                cn(
                  'flex min-h-10 items-center gap-3 rounded-base px-3 py-1.5 transition-state',
                  isActive
                    ? 'bg-primary-tint text-on-primary-tint'
                    : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    size={20}
                    strokeWidth={isActive ? 2 : 1.75}
                    className={cn('shrink-0', isActive && 'text-primary')}
                    aria-hidden
                  />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate type-label-lg">{label}</span>
                    <span
                      className={cn(
                        'truncate type-label-sm',
                        isActive ? 'text-on-primary-tint/80' : 'text-on-surface-variant',
                      )}
                    >
                      {sub}
                    </span>
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
      </div>

      <div className="flex items-center gap-2 border-t border-outline-variant p-4">
        <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary-container type-label-md text-on-secondary-container">
          박
        </span>
        <span className="min-w-0">
          <span className="block truncate type-label-md text-on-surface">박서연 · HR 매니저</span>
          <span className="block truncate type-body-sm text-on-surface-variant">
            인사·평가 전체 권한
          </span>
        </span>
      </div>
    </aside>
  );
}
