import { format } from 'date-fns';

const isEmpty = (v) => v === null || v === undefined || v === '';

export const formatDate = (d) => (isEmpty(d) ? '—' : format(new Date(d), 'yyyy.MM.dd'));
export const formatDateTime = (d) => (isEmpty(d) ? '—' : format(new Date(d), 'yyyy.MM.dd HH:mm'));
export const formatNumber = (n) => (isEmpty(n) ? '—' : Number(n).toLocaleString('ko-KR'));
export const formatPercent = (n, digits = 1) =>
  isEmpty(n) ? '—' : `${Number(n).toFixed(digits).replace(/\.0$/, '')}%`;
