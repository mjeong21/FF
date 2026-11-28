import { create } from 'zustand';

const getInitialTheme = () =>
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    ? 'dark'
    : 'light';

export const useUiStore = create((set) => ({
  /** 'hr' | 'leader' — 업무 화면(채용·수습평가·오프보딩) 역할 */
  role: 'hr',
  setRole: (role) => set({ role }),

  /** 'hr' | 'newhire' — 온보딩 화면 역할 (업무 역할과 별도로 유지) */
  onboardingRole: 'hr',
  setOnboardingRole: (onboardingRole) => set({ onboardingRole }),

  theme: getInitialTheme(),
  toggleTheme: () =>
    set((s) => {
      const theme = s.theme === 'dark' ? 'light' : 'dark';
      document.documentElement.classList.toggle('dark', theme === 'dark');
      try {
        localStorage.setItem('hr-theme', theme);
      } catch {
        /* noop */
      }
      return { theme };
    }),

  sidebarOpen: false,
  setSidebarOpen: (sidebarOpen) => set({ sidebarOpen }),
}));
