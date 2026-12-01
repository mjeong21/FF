export const REPORT_STATUS = {
  AI_DRAFT: { label: 'HR 검토 전', tone: 'warning' },
  HR_REVIEWED: { label: 'HR 검토 완료', tone: 'info' },
  DELIVERED: { label: '리더 전달 완료', tone: 'success' },
};

export const TASK_STATUS = {
  전달됨: 'info',
  '진행 중': 'warning',
  '조치 완료': 'success',
  보류: 'neutral',
};

export const PRIORITY = { high: '우선순위 높음', medium: '우선순위 보통', low: '우선순위 낮음' };

export const RUN_STATUS = {
  running: { label: '분석 중', tone: 'ai' },
  succeeded: { label: '분석 완료', tone: 'success' },
  failed: { label: '분석 실패', tone: 'error' },
};
