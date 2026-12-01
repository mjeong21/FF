import { fileURLToPath, URL } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { hrApi } from './server/api.js';

/** 오프보딩은 별도 Node API 서버(server/index.js, npm run dev:server)가 응답한다. 나머지 /api/* 는 hrApi 미들웨어 */
const API_TARGET = process.env.API_TARGET ?? 'http://localhost:8787';
const proxy = { '/api/offboarding': { target: API_TARGET, changeOrigin: true } };

export default defineConfig(({ mode }) => {
  // 접두사 없이 전부 읽는다 — 서버 측 미들웨어 전용. VITE_ 가 아닌 값은 브라우저 번들에 들어가지 않는다
  const env = { ...process.env, ...loadEnv(mode, process.cwd(), '') };

  return {
    plugins: [react(), tailwindcss(), hrApi(env)],
    server: { port: 19070, strictPort: true, proxy },
    preview: { port: 19070, strictPort: true, proxy },
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
  };
});
