// 작업 one-on-one.sync · one-on-one.analyze. 설계: docs/jobs-design.md 2-4 · 6절
//   sync     면담 기록을 읽어 와 화면 기록(one_on_one_records)에 넣는다. AI 호출 없음. 새 기록마다 analyze 를 등록한다
//   analyze  기록 한 건의 요약 · 주제 · 후속 질문 초안을 만들고, 주제 · 팀별 집계를 다시 낸다
// 면담 본문은 저장하지 않는다 — 분석할 때 원본에서 다시 읽는다. 저장되는 것은 요약 카드뿐이다.
// 데이터팩 기록은 이미 번호(구성원-01)로 가명 처리돼 있다. 그래도 AI 에 넣기 전에 연락처 · 주소 패턴을 한 번 더 가린다.
import { mask } from '../../masking.js';
import { PermanentError } from '../runner.js';

export const PROMPT_VERSION = 'one-on-one.analyze/1';

const SYSTEM = `당신은 HR 담당자가 1on1 면담 기록을 정리하는 일을 돕는 조수입니다.
가명 처리된 면담 기록 한 건을 받아, 리더에게 공유할 요약 카드 초안을 만듭니다.

규칙:
- 기록에 적힌 내용만 씁니다. 추측하거나 지어내지 않습니다.
- summary 는 조직 차원에서 볼 이슈 중심의 2문장(150자 이내). 개인을 알아볼 수 있는 사정(가족·건강·특정 사건의 날짜와 인물)은 빼고 요지만 남깁니다.
- 구성원을 평가하지 않습니다. 잘했다·못했다는 판단을 쓰지 않습니다.
- tags 는 1~3개의 짧은 주제어(10자 이내). 아래 [기존 주제어]에 맞는 것이 있으면 그 표현을 그대로 씁니다.
- questions 는 다음 면담에서 리더가 물어볼 만한 후속 질문 1~2개.
- issues 는 이 기록에서 언급된 이슈 수(각 0~5): process(업무 프로세스) · communication(커뮤니케이션) · growth(성장·보상).
- needsAction 은 조직이 조치해야 할 반복 문제가 분명히 언급됐으면 true.
- 아래 JSON 만 출력합니다. 설명·머리말·코드블록 표시를 붙이지 않습니다.

{"summary":"...","tags":["..."],"questions":["..."],"issues":{"process":0,"communication":0,"growth":0},"needsAction":false}`;

const clamp = (n) => Math.max(0, Math.min(5, Math.round(Number(n) || 0)));

function validate(data) {
  const summary = typeof data?.summary === 'string' ? data.summary.trim().slice(0, 300) : '';
  if (summary.length < 10) throw new Error('요약이 없습니다');
  const strings = (v, max, len) =>
    (Array.isArray(v) ? v : [])
      .filter((x) => typeof x === 'string' && x.trim())
      .map((x) => x.trim().slice(0, len))
      .slice(0, max);
  const tags = strings(data.tags, 3, 20);
  if (!tags.length) throw new Error('주제어가 없습니다');
  return {
    summary,
    tags,
    questions: strings(data.questions, 2, 300),
    issues: {
      process: clamp(data.issues?.process),
      communication: clamp(data.issues?.communication),
      growth: clamp(data.issues?.growth),
    },
    needsAction: data.needsAction === true,
  };
}

export const createOneOnOneSyncHandler =
  ({ missions, source, queue }) =>
  async (job) => {
    if (!source.available()) {
      // 원본에 닿지 못하면 동기화 시각만 남긴다 (기록은 건드리지 않는다)
      await missions.applySync(null, { source: source.name });
      return {
        result: { available: false, note: '면담 기록 원본 폴더가 없어 시각만 기록했습니다' },
      };
    }
    const records = source.listRecords();
    const { added, total, pending } = await missions.applySync(records, { source: source.name });
    for (const id of pending)
      await queue.enqueue({
        type: 'one-on-one.analyze',
        targetRef: `one_on_one_records:${id}`,
        payload: { recordId: id },
        requestedBy: job.requestedBy,
      });
    return {
      result: { available: true, read: records.length, added, total, analyze: pending.length },
    };
  };

export const createOneOnOneAnalyzeHandler =
  ({ missions, source, llm }) =>
  async (job) => {
    const id = job.payload.recordId;
    const record = source.getRecord(id);
    if (!record) throw new PermanentError(`면담 기록 원본이 없습니다: ${id}`);
    const known = await missions.keywordLabels();
    const safe = mask(record.body, { alias: '' }).maskedText;
    const { data, model } = await llm.completeJson({
      system: SYSTEM,
      user: `[기존 주제어] ${known.join(', ') || '(없음)'}\n\n[면담 기록 — 가명 처리됨 · ${record.team} · ${record.round}]\n${safe}`,
      maxTokens: 900,
      timeout: 120000,
      validate,
    });
    const saved = await missions.applyRecordAnalysis(id, data, { team: record.team });
    if (!saved) throw new PermanentError(`화면 기록이 없습니다: ${id}`);
    return { result: { tags: data.tags.length, promptVersion: PROMPT_VERSION }, model };
  };
