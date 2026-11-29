// 온보딩 도우미 평가: 질문 세트로 「답함 / HR 에 넘김」 판단과 1순위 근거 문단을 확인한다.
//   npm run eval:onboarding            LLM 없이 규칙 판단만 본다 (게이트웨이 주소를 비워 원문 인용 경로로 돌린다)
//   npm run eval:onboarding -- --llm   LiteLLM 게이트웨이까지 거친 최종 결과를 본다
// expect: 근거 문단 id 의 일부(답해야 함. 배열이면 그중 하나) 또는 null(자료에 없음 → 넘겨야 함). history 는 이어지는 질문 시험용.
import { createChat } from '../server/onboardingChat.js';

const useLlm = process.argv.includes('--llm');
const chat = createChat(
  useLlm ? process.env : { ...process.env, ONBOARDING_LITELLM_URL: 'http://127.0.0.1:9' },
);
const leave = [
  { from: 'user', text: '휴가는 어떻게 신청하나요?' },
  { from: 'ai', text: '(앞 답변)', chunkIds: ['10_사내규정_감명본/02_휴가규정.md#5'] },
];
const CASES = [
  ['휴가는 어떻게 신청하나요?', '02_휴가규정.md#5'],
  ['어느 채널에서 신청하나요?', '02_휴가규정.md#5', leave],
  ['당일에 갑자기 써야 하면요?', '02_휴가규정.md#5', leave],
  ['법인카드는 언제 받을 수 있나요?', null, leave],
  ['급여일은 언제인가요?', '04_급여.md#1', leave],
  ['연차는 언제 생기나요?', '02_휴가규정.md#2'],
  ['급여일은 언제인가요?', '04_급여.md#1'],
  ['급여명세서는 어디서 보나요?', '04_급여.md#2'],
  ['재택근무 날 근무시간은 어떻게 되나요?', '01_근태규정.md#1'],
  ['사무실 출근일은 언제인가요?', ['01_근태규정.md#3.3', '06_사무실출근과_업무루틴.md#1']],
  ['반차와 반반차는 몇 시간인가요?', '02_휴가규정.md'],
  ['일일 업무 공유는 어떻게 하나요?', '06_사무실출근과_업무루틴.md#2'],
  ['보안 사고가 나면 어떻게 하나요?', '07_신규입사자_보안교육.md#4'],
  ['리프레시 휴가는 언제 받나요?', '05_복리후생.md#2'],
  ['경조휴가는 며칠인가요?', '02_휴가규정.md#6'],
  ['건강검진 받을 때 공가를 쓸 수 있나요?', '02_휴가규정.md#7'],
  ['휴게시간은 어떻게 쓰나요?', '01_근태규정.md#3.1'],
  ['외근할 때는 어떻게 기록하나요?', '01_근태규정.md'],
  ['자기개발비는 어떻게 신청하나요?', '05_복리후생.md#1'],
  ['화면 잠금은 몇 분으로 설정하나요?', '07_신규입사자_보안교육.md'],
  ['월간 PC 보안 점검은 무엇을 하나요?', '07_신규입사자_보안교육.md#5'],
  ['단축근로는 어떻게 신청하나요?', '03_맞춤휴가_휴직_단축근로.md'],
  ['배우자 출산휴가는 며칠인가요?', '08_개정이력.md#1'],
  ['회식비는 어떻게 쓰나요?', '05_복리후생.md#5'],
  ['법인카드는 언제 받을 수 있나요?', null],
  ['주차 지원 되나요?', null],
  ['오늘 날씨 어때요?', null],
  ['스톡옵션은 언제 받나요?', null],
  ['노트북은 어떤 모델을 주나요?', null],
  ['명함은 어디서 신청해요?', null],
  ['점심 식대 한도가 얼마예요?', null],
];

let ok = 0;
for (const [q, expect, history] of CASES) {
  const r = await chat.answer({ message: q, history });
  const got = r.kind === 'answer' ? r.sources.map((s) => s.id) : [];
  const pass =
    expect === null
      ? r.kind === 'none'
      : got.some((id) => [expect].flat().some((x) => id.includes(x)));
  if (pass) ok += 1;
  const flags = [
    r.followup ? '이어짐' : '',
    r.escalate ? 'HR확인' : '',
    r.notice ? '표시' : '',
    r.mode ?? '',
  ]
    .filter(Boolean)
    .join(',');
  console.log(
    `${pass ? '○' : '✗'} ${history ? '↳ ' : ''}${q}  → ${r.kind === 'none' ? `넘김 (${r.reason})` : got.map((id) => id.split('/').pop()).join(' | ')}${flags ? `  [${flags}]` : ''}`,
  );
}
console.log(`\n${ok} / ${CASES.length} 통과 (${useLlm ? 'LLM 포함' : '규칙 판단만'})`);
