import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { onboardingApi } from './server/onboardingApi.js';

export default defineConfig(({ mode }) => {
  // 접두사 없이 전부 읽는다 — 서버 측 미들웨어 전용. VITE_ 가 아닌 값은 브라우저 번들에 들어가지 않는다
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') };

  return {
    plugins: [react(), tailwindcss(), onboardingApi(env)],
    server: { port: 19070, strictPort: true },
    preview: { port: 19070, strictPort: true },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
  };
});
