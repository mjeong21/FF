// 작업 recruiting.analyze — 공고의 자격 요건과 가린 이력서 본문으로 적합성 분석 초안을 만든다. 설계: docs/jobs-design.md 2-4
// AI 입력: 공고 요건 + 가린 본문 (이름은 번호, 연락처 · 주소 · 주민번호 · 처우 없음). 가림 확인이 끝난 이력서만 온다.
// 초안만 만든다 — 지원자의 검토 단계는 바꾸지 않고, 합격 · 불합격 표현을 쓰지 않는다.
// 근거는 이력서에 실제로 있는 문장이어야 한다. 인용(quote)이 본문에 없으면 그 요건은 «추가 확인»으로 내린다.
import { PermanentError } from '../runner.js';

export const PROMPT_VERSION = 'recruiting.analyze/1';

const SYSTEM = `당신은 HR 담당자의 서류 검토를 돕는 조수입니다.
채용 공고의 자격 요건 목록과 가명 처리된 이력서를 받아, 요건마다 이력서에 근거가 있는지 정리합니다.

규칙:
- 이력서에 적힌 내용만 근거로 씁니다. 추측하거나 지어내지 않습니다.
- 요건마다 result 를 고릅니다: "met"(이력서에 분명한 근거가 있음) · "check"(일부만 있거나 면접에서 확인이 필요함) · "unmet"(근거가 없음).
- quote 에는 근거가 된 이력서 구절을 **글자 그대로** 옮깁니다(한 줄 이내). 근거가 없으면 빈 문자열.
- evidence 는 quote 를 바탕으로 한 한 문장 요약입니다(80자 이내). 근거가 없으면 무엇이 적혀 있지 않은지 씁니다.
- questions 는 면접에서 확인할 질문 2~3개. "check" 나 "unmet" 요건을 먼저 다룹니다.
- headline 은 "경력 N년 · 분야" 형식 20자 이내.
- 합격·불합격, 채용 추천 여부, 점수는 쓰지 않습니다. 판단은 사람이 합니다.
- 지원자를 가리킬 때는 이력서에 적힌 번호를 그대로 씁니다.
- 아래 JSON 만 출력합니다. 설명·머리말·코드블록 표시를 붙이지 않습니다. requirements 는 받은 요건과 같은 순서 · 같은 개수입니다.

{"headline":"...","requirements":[{"index":1,"result":"met","quote":"...","evidence":"..."}],"questions":["..."]}`;

const flat = (s) => String(s).replace(/\s+/g, ' ').trim();

export const createRecruitingAnalyzeHandler =
  ({ missions, llm }) =>
  async (job) => {
    const id = job.payload.candidateId;
    const input = await missions.analysisInput(id).catch((e) => {
      throw e.status === 404 ? new PermanentError(e.message) : e;
    });
    if (input.locked) throw new PermanentError(input.locked);
    const resume = flat(input.maskedText);

    const validate = (data) => {
      const rows = Array.isArray(data?.requirements) ? data.requirements : [];
      if (rows.length !== input.requirements.length)
        throw new Error(`요건 수가 맞지 않습니다 (${rows.length} / ${input.requirements.length})`);
      const requirements = input.requirements.map((title, i) => {
        const r = rows.find((x) => Number(x?.index) === i + 1) ?? rows[i] ?? {};
        const quote = typeof r.quote === 'string' ? flat(r.quote) : '';
        let result = ['met', 'check', 'unmet'].includes(r.result) ? r.result : 'check';
        let evidence = typeof r.evidence === 'string' ? r.evidence.trim().slice(0, 200) : '';
        // 근거로 든 구절이 이력서에 없으면 충족으로 두지 않는다
        const grounded = quote.length >= 4 && resume.includes(quote);
        if (result === 'met' && !grounded) {
          result = 'check';
          evidence = '이력서에서 근거 구절을 확인하지 못함 — 면접에서 확인 필요';
        }
        if (!evidence)
          evidence = result === 'unmet' ? '이력서에 관련 내용 없음' : '면접에서 확인 필요';
        return { title, evidence, result };
      });
      const questions = (Array.isArray(data?.questions) ? data.questions : [])
        .filter((q) => typeof q === 'string' && q.trim())
        .map((q) => q.trim().slice(0, 300))
        .slice(0, 4);
      if (!questions.length) throw new Error('면접 질문이 없습니다');
      const headline = typeof data?.headline === 'string' ? data.headline.trim().slice(0, 30) : '';
      return { requirements, questions, headline };
    };

    const { data, model } = await llm.completeJson({
      system: SYSTEM,
      user: `[채용 공고] ${input.jobTitle}\n\n[자격 요건]\n${input.requirements
        .map((r, i) => `${i + 1}. ${r}`)
        .join('\n')}\n\n[이력서 — 가명 처리됨]\n${input.maskedText}`,
      maxTokens: 1500,
      validate,
    });
    const saved = await missions.applyAnalysis(id, data);
    if (!saved) throw new PermanentError('그 사이 검토가 끝나 분석 초안을 반영하지 않았습니다');
    return {
      result: {
        requirements: data.requirements.length,
        met: data.requirements.filter((r) => r.result === 'met').length,
        score: saved.score,
        promptVersion: PROMPT_VERSION,
      },
      model,
    };
  };
