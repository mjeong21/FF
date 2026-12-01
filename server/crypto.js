// 개인정보 암호화 — AES-256-GCM (node:crypto, 의존성 없음). 설계: docs/jobs-design.md 4-4
//   키: .env.local 의 AES_256_ENCRYPTION_KEY — 16진수 64자(32바이트). 만들기: openssl rand -hex 32
//   형식: v1.<키 표식>.<iv>.<tag>.<암호문>  (각각 base64url)
//   IV 는 값마다 새로 만든 12바이트 난수 — 같은 전화번호도 매번 다른 암호문이 된다.
//   AAD(묶기)에 '<행 id>:<종류>' 를 넣어, 암호문을 다른 행에 옮겨 붙이면 풀리지 않는다.
// 키를 잃으면 암호문을 되살릴 수 없다. 키와 평문은 로그 · 응답 · 오류 문장에 쓰지 않는다.
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';

const parseKey = (hex) => (/^[0-9a-fA-F]{64}$/.test(hex ?? '') ? Buffer.from(hex, 'hex') : null);
/** 어떤 키로 암호화했는지 알아보는 표식 (키 자체를 드러내지 않는다) */
const keyId = (key) => createHash('sha256').update(key).digest('hex').slice(0, 8);
const b64 = (buf) => buf.toString('base64url');

export function createCipher(env = process.env) {
  const raw = env.AES_256_ENCRYPTION_KEY ?? '';
  const key = parseKey(raw);
  const prev = parseKey(env.AES_256_ENCRYPTION_KEY_PREV ?? '');
  const reason = key
    ? null
    : raw
      ? 'AES_256_ENCRYPTION_KEY 는 16진수 64자여야 합니다 (openssl rand -hex 32)'
      : 'AES_256_ENCRYPTION_KEY 가 없습니다 (.env.local)';
  const keys = new Map([key, prev].filter(Boolean).map((k) => [keyId(k), k]));
  const need = () => {
    if (!key) throw new Error(reason);
  };

  return {
    ready: Boolean(key),
    reason,
    keyId: key ? keyId(key) : null,

    encrypt(plain, aad) {
      need();
      const iv = randomBytes(12);
      const c = createCipheriv('aes-256-gcm', key, iv);
      c.setAAD(Buffer.from(String(aad), 'utf8'));
      const ct = Buffer.concat([c.update(String(plain), 'utf8'), c.final()]);
      return ['v1', keyId(key), b64(iv), b64(c.getAuthTag()), b64(ct)].join('.');
    },

    /** @throws 키가 다르거나, 암호문이 손상됐거나, 다른 행의 암호문이면 던진다 */
    decrypt(token, aad) {
      need();
      const [v, kid, iv, tag, ct] = String(token).split('.');
      if (v !== 'v1' || !ct) throw new Error('암호문 형식이 아닙니다');
      const k = keys.get(kid);
      if (!k)
        throw new Error(
          '이 암호문을 만든 키가 없습니다 (AES_256_ENCRYPTION_KEY 가 바뀌었는지 확인)',
        );
      const d = createDecipheriv('aes-256-gcm', k, Buffer.from(iv, 'base64url'));
      d.setAAD(Buffer.from(String(aad), 'utf8'));
      d.setAuthTag(Buffer.from(tag, 'base64url'));
      try {
        return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
      } catch {
        throw new Error('복호화하지 못했습니다 (암호문이 손상됐거나 다른 기록의 암호문입니다)');
      }
    },

    /** 지금 키로 만든 암호문인가 (키 교체 대상 확인) */
    isCurrent: (token) => Boolean(key) && String(token).split('.')[1] === keyId(key),
  };
}
