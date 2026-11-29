import { delay, http, HttpResponse } from 'msw';
import { overview } from './data/overview';
import { recruiting } from './data/recruiting';
import { probation } from './data/probation';
import { oneOnOne } from './data/oneOnOne';
import { offboarding } from './data/offboarding';

const get = (path, data) =>
  http.get(path, async () => {
    await delay(350);
    return HttpResponse.json(structuredClone(data));
  });

export const handlers = [
  get('/api/overview', overview),
  get('/api/recruiting', recruiting),
  // /api/onboarding/* 는 목업이 아니라 Vite 서버 미들웨어(server/onboardingApi.js)가 응답한다
  get('/api/probation', probation),
  get('/api/one-on-one', oneOnOne),
  get('/api/offboarding', offboarding),
];
