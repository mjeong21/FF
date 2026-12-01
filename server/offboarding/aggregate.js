import { CATEGORIES } from './categories.js';

/**
 * 분류 결과 집계 — 숫자는 AI 가 아니라 코드가 계산한다.
 * @param {Array} records listRecords() 결과
 * @param {Record<string, any>} analyses recordId → analysis
 */
export function aggregate(records, analyses) {
  const analyzed = records.filter((r) => analyses[r.id]);
  const interviewed = records.filter((r) => r.hasInterview);

  const primary = {};
  const anyIssue = {};
  for (const r of analyzed) {
    const a = analyses[r.id];
    (primary[a.primaryCategory] ??= []).push(r.id);
    const cats = new Set([a.primaryCategory, ...a.categories, ...a.issues.map((i) => i.category)]);
    for (const c of cats) (anyIssue[c] ??= []).push(r.id);
  }

  const toList = (obj) =>
    Object.entries(obj)
      .map(([category, recordIds]) => ({
        category,
        label: CATEGORIES[category] ?? category,
        count: recordIds.length,
        recordIds,
      }))
      .sort((x, y) => y.count - x.count);

  const divisions = {};
  for (const r of records) {
    const d = (divisions[r.division] ??= { division: r.division, total: 0, analyzed: 0, categories: {} });
    d.total += 1;
    const a = analyses[r.id];
    if (a) {
      d.analyzed += 1;
      for (const c of new Set([a.primaryCategory, ...a.categories])) {
        d.categories[c] = (d.categories[c] ?? 0) + 1;
      }
    }
  }

  return {
    totals: {
      records: records.length,
      interviewed: interviewed.length,
      analyzed: analyzed.length,
    },
    primaryReasons: toList(primary),
    recurringIssues: toList(anyIssue).filter((x) => x.count >= 2),
    byDivision: Object.values(divisions)
      .map((d) => {
        const top = Object.entries(d.categories).sort((x, y) => y[1] - x[1])[0];
        return {
          division: d.division,
          total: d.total,
          analyzed: d.analyzed,
          topCategory: top ? { category: top[0], label: CATEGORIES[top[0]], count: top[1] } : null,
        };
      })
      .sort((x, y) => y.total - x.total),
    notAnalyzed: interviewed.filter((r) => !analyses[r.id]).map((r) => r.id),
  };
}
