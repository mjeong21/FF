import { delay, http, HttpResponse } from 'msw';
import { overview } from './data/overview';
import { recruiting } from './data/recruiting';
import { onboarding } from './data/onboarding';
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
  get('/api/onboarding', onboarding),
  get('/api/probation', probation),
  get('/api/one-on-one', oneOnOne),
  get('/api/offboarding', offboarding),
];
