import { delay, http, HttpResponse } from 'msw';
import { overview } from './data/overview';
import { recruiting } from './data/recruiting';
import { onboarding } from './data/onboarding';
import { probation } from './data/probation';
import { oneOnOne } from './data/oneOnOne';

const get = (path, data) =>
  http.get(path, async () => {
    await delay(350);
    return HttpResponse.json(structuredClone(data));
  });

// /api/offboarding 은 실제 Node 서버(server/)가 처리한다 (vite.config.js proxy)
export const handlers = [
  get('/api/overview', overview),
  get('/api/recruiting', recruiting),
  get('/api/onboarding', onboarding),
  get('/api/probation', probation),
  get('/api/one-on-one', oneOnOne),
];
