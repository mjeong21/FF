import { useEffect } from 'react';
import { Outlet, useLocation, useMatches } from 'react-router';
import { Sidebar } from '@/components/shell/Sidebar';
import { Header } from '@/components/shell/Header';
import { Toaster } from '@/components/ui/Toaster';
import { useUiStore } from '@/stores/uiStore';

export default function AppShell() {
  const matches = useMatches();
  const handle = [...matches].reverse().find((m) => m.handle)?.handle ?? {};
  const { pathname } = useLocation();
  const sidebarOpen = useUiStore((s) => s.sidebarOpen);
  const setSidebarOpen = useUiStore((s) => s.setSidebarOpen);

  useEffect(() => {
    document.title = handle.title ? `${handle.title} — HR AI Workspace` : 'HR AI Workspace';
    window.scrollTo(0, 0);
  }, [pathname, handle.title]);

  useEffect(() => {
    if (!sidebarOpen) return;
    const onKey = (e) => e.key === 'Escape' && setSidebarOpen(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [sidebarOpen, setSidebarOpen]);

  return (
    <div className="flex min-h-screen bg-background text-on-background">
      {/* 데스크톱: 고정 사이드바 */}
      <div className="sticky top-0 hidden h-screen lg:block">
        <Sidebar />
      </div>

      {/* < 1024px: 오버레이 드로어 */}
      {sidebarOpen && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <button
            type="button"
            aria-label="메뉴 닫기"
            className="absolute inset-0 bg-inverse-surface/40"
            onClick={() => setSidebarOpen(false)}
          />
          <div className="relative h-full w-60 animate-surface-enter">
            <Sidebar onNavigate={() => setSidebarOpen(false)} />
          </div>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <Header
          title={handle.title}
          description={handle.description}
          privacy={handle.privacy}
          back={handle.back}
          scope={handle.scope}
          roleScope={handle.roleScope}
        />
        <main className="min-w-0 flex-1 p-6">
          <Outlet />
        </main>
      </div>
      <Toaster />
    </div>
  );
}
