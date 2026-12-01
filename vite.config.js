import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

/** 실제 Node API 서버(server/)로 보내는 경로. 나머지 /api/* 는 MSW 목업이 처리한다 */
const API_TARGET = process.env.API_TARGET ?? 'http://localhost:8787';
const proxy = { '/api/offboarding': { target: API_TARGET, changeOrigin: true } };

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
  },
  server: { proxy },
  preview: { proxy },
});
