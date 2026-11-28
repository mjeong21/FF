import { create } from 'zustand';

const getInitialTheme = () =>
  typeof document !== 'undefined' && document.documentElement.classList.contains('dark')
    ? 'dark'
    : 'light';

export const useUiStore = create((set) => ({
  /** 'hr' | 'leader' — 헤더 역할 전환 */
  role: 'hr',
  setRole: (role) => set({ role }),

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
