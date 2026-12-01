export const ratingOptions = [
  [1, '크게 미달'],
  [2, '일부 충족'],
  [3, '기준 충족'],
  [4, '기준 초과'],
  [5, '기준을 크게 넘었으며 근거로 확인됨'],
];

export const unratedLabel = '판단 근거 부족';

export function isRating(score) {
  return (
    (typeof score === 'number' || typeof score === 'string') &&
    ratingOptions.some(([value]) => value === Number(score))
  );
}

export function isScoredQuestion(question = '') {
  return (
    question.length <= 90 &&
    /^[^?？\r\n]+[?？]$/.test(question) &&
    /어느\s*정도|어떤\s*수준|어느\s*수준|얼마나/.test(question) &&
    !/설명해|서술해|작성해|적어\s*주|예를\s*들어|알려\s*주/.test(question)
  );
}

export function ratingQuestion({ title, question }) {
  return isScoredQuestion(question)
    ? question
    : `수습 대상자는 ‘${title}’에서 합의한 기준을 어느 정도 충족했나요?`;
}

export function canSupplementScore(review, evaluator) {
  return !!(
    review.useCutoff &&
    !review.decision &&
    evaluator.role === '리더' &&
    evaluator.submittedAt &&
    evaluator.answers?.some((answer) => answer?.unrated)
  );
}
