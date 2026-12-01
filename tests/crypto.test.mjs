import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createCipher } from '../server/crypto.js';

const KEY = '0123456789abcdef'.repeat(4);
const OTHER = 'fedcba9876543210'.repeat(4);

test('암호화한 값을 같은 묶기(AAD)로 되돌린다', () => {
  const c = createCipher({ AES_256_ENCRYPTION_KEY: KEY });
  const token = c.encrypt('010-1234-5678', 'recruiting_resume_bodies:RS-1:phone:1');
  assert.ok(!token.includes('010'));
  assert.match(token, /^v1\.[0-9a-f]{8}\.[\w-]+\.[\w-]+\.[\w-]+$/);
  assert.equal(c.decrypt(token, 'recruiting_resume_bodies:RS-1:phone:1'), '010-1234-5678');
});

test('같은 값도 매번 다른 암호문이 된다', () => {
  const c = createCipher({ AES_256_ENCRYPTION_KEY: KEY });
  assert.notEqual(c.encrypt('같은 값', 'a'), c.encrypt('같은 값', 'a'));
});

test('다른 행의 암호문 · 손상된 암호문 · 다른 키는 풀리지 않는다', () => {
  const c = createCipher({ AES_256_ENCRYPTION_KEY: KEY });
  const token = c.encrypt('비밀', 'row-1');
  assert.throws(() => c.decrypt(token, 'row-2'), /복호화하지 못했습니다/);
  const parts = token.split('.');
  parts[4] = `${parts[4].slice(0, -2)}AA`;
  assert.throws(() => c.decrypt(parts.join('.'), 'row-1'), /복호화하지 못했습니다/);
  assert.throws(
    () => createCipher({ AES_256_ENCRYPTION_KEY: OTHER }).decrypt(token, 'row-1'),
    /키가 없습니다/,
  );
});

test('키가 없거나 모양이 틀리면 준비되지 않은 상태가 되고 암호화를 거절한다', () => {
  for (const env of [
    {},
    { AES_256_ENCRYPTION_KEY: 'abc' },
    { AES_256_ENCRYPTION_KEY: 'z'.repeat(64) },
  ]) {
    const c = createCipher(env);
    assert.equal(c.ready, false);
    assert.ok(c.reason);
    assert.throws(() => c.encrypt('x', 'a'));
  }
});

test('옛 키(PREV)로 만든 암호문도 풀고, 지금 키인지 구분한다', () => {
  const old = createCipher({ AES_256_ENCRYPTION_KEY: OTHER });
  const token = old.encrypt('값', 'a');
  const c = createCipher({ AES_256_ENCRYPTION_KEY: KEY, AES_256_ENCRYPTION_KEY_PREV: OTHER });
  assert.equal(c.decrypt(token, 'a'), '값');
  assert.equal(c.isCurrent(token), false);
  assert.equal(c.isCurrent(c.encrypt('값', 'a')), true);
});
