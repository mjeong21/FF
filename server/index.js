import './env.js'; // 반드시 첫 import — 이후 모듈이 환경 변수를 읽는다
import express from 'express';
import { router as offboardingRouter } from './offboarding/routes.js';
import { getProvider } from './offboarding/agent.js';

const app = express();
app.use(express.json({ limit: '1mb' }));

app.use('/api/offboarding', offboardingRouter);

app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(500).json({ message: '서버 오류가 발생했습니다.' });
});

const port = Number(process.env.PORT ?? 8787);
app.listen(port, () => {
  const p = getProvider();
  const key = p.hasCredentials() ? '설정됨' : '없음 (에이전트 실행 불가)';
  console.log(`[api] http://localhost:${port}  · AI: ${p.label} (${p.model}) · ${p.keyName}: ${key}`);
});
