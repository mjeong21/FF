import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findLeftover, guessName, mask, restore } from '../server/masking.js';

const RESUME = `이름: 홍길동
연락처: 010-1234-5678 / 02) 345-6789
이메일: gildong.hong@example.com
주민등록번호: 900101-1234567
주소: 서울특별시 강남구 테헤란로 123, 4층
희망 연봉: 6,500만원

[경력]
2021.03 ~ 현재  가나다소프트 프로덕트 디자이너 (경기 성남시 분당구 판교역로 235 근무)
- 홍길동은 B2B SaaS 디자인 시스템을 4년간 운영
- 정산 대시보드 개편 2022.03–2025.10`;

test('연락처 · 주소 · 주민번호 · 연봉 · 이름을 가린다', () => {
  const r = mask(RESUME, { name: '홍길동', alias: '지원자-PD-03-001' });
  for (const leaked of [
    '010-1234-5678',
    '345-6789',
    'gildong',
    '900101',
    '테헤란로',
    '판교역로',
    '6,500',
    '홍길동',
  ])
    assert.ok(!r.maskedText.includes(leaked), `가린 본문에 남음: ${leaked}`);
  assert.deepEqual(
    {
      phone: r.report.phone,
      email: r.report.email,
      rrn: r.report.rrn,
      address: r.report.address,
      salary: r.report.salary,
      name: r.report.name,
    },
    { phone: 2, email: 1, rrn: 1, address: 2, salary: 1, name: 2 },
  );
  assert.ok(r.maskedText.includes('처우 협의 중'));
  assert.ok(r.maskedText.includes('지원자-PD-03-001은 B2B SaaS'));
  assert.deepEqual(findLeftover(r.maskedText), []);
});

test('경력 기간 같은 숫자는 건드리지 않는다', () => {
  const r = mask(RESUME, { name: '홍길동', alias: 'A' });
  assert.ok(r.maskedText.includes('2022.03–2025.10'));
  assert.ok(r.maskedText.includes('2021.03 ~ 현재'));
});

test('표식 본문에는 개인정보가 없고, 값과 합치면 원문이 된다', () => {
  const r = mask(RESUME, { name: '홍길동', alias: 'A' });
  for (const p of r.pii) assert.ok(!r.rawTagged.includes(p.value), `표식 본문에 남음: ${p.kind}`);
  assert.equal(restore(r.rawTagged, r.pii), RESUME);
});

test('HR 이 짚은 문자열(extra)도 표식으로 바꾼다', () => {
  const r = mask(RESUME, { alias: 'A', extra: ['가나다소프트'] });
  assert.ok(!r.rawTagged.includes('가나다소프트'));
  assert.equal(r.report.manual, 1);
  assert.equal(restore(r.rawTagged, r.pii), RESUME);
});

test('가린 뒤에 남은 연락처를 찾아낸다', () => {
  assert.deepEqual(findLeftover('문의 010 9999 8888'), ['phone']);
  assert.deepEqual(findLeftover('a.b@c.co.kr 그리고 880101-2345678').sort(), ['email', 'rrn']);
  assert.deepEqual(findLeftover('경력 6년 · 2019.07 – 2022.02'), []);
});

test('파일 이름이나 본문에서 이름을 찾는다', () => {
  assert.equal(guessName('Resume_홍길동.pdf'), '홍길동');
  assert.equal(guessName('홍길동_이력서.docx'), '홍길동');
  assert.equal(guessName('cv.pdf', '성명: 김철수\n경력'), '김철수');
  assert.equal(guessName('cv.pdf', '경력 사항'), null);
});
