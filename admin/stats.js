/* 설문 통계 계산. 번호(1~5)로 답한 값만 평균에 넣고, 예외 응답과 빈칸은 뺍니다. */
(function (root) {
  'use strict';
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const variance = (a) => { const m = mean(a); return a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1); };
  const desc = (a) => ({ n: a.length, mean: a.length ? mean(a) : null, sd: a.length > 1 ? Math.sqrt(variance(a)) : null });
  const num = (r, n) => { const v = r.answers['q' + n]; return typeof v === 'number' ? v : null; };
  /* 한 사람의 영역 점수 = 그 영역에서 번호로 답한 문항의 평균 */
  const score = (r, sec) => { const v = sec.items.map((i) => num(r, i.n)).filter((x) => x !== null); return { mean: v.length ? mean(v) : null, n: v.length }; };
  const area = (rows, sec) => desc(rows.map((r) => score(r, sec).mean).filter((x) => x !== null));
  /* 크론바흐 알파: 영역 문항에 모두 번호로 답한 사람만 사용 */
  const alpha = (rows, sec) => {
    const full = rows.map((r) => sec.items.map((i) => num(r, i.n))).filter((a) => a.every((x) => x !== null));
    const k = sec.items.length;
    if (full.length < 2) return { n: full.length, value: null };
    const total = variance(full.map((a) => a.reduce((x, y) => x + y, 0)));
    if (!total) return { n: full.length, value: null };
    let s = 0; for (let j = 0; j < k; j += 1) s += variance(full.map((a) => a[j]));
    return { n: full.length, value: k / (k - 1) * (1 - s / total) };
  };
  const dist = (rows, n) => { const d = {}; rows.forEach((r) => { const v = r.answers['q' + n]; const k = v === undefined ? 'blank' : String(v); d[k] = (d[k] || 0) + 1; }); return d; };
  const median = (a) => { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
  /* 엑셀이 수식으로 잘못 읽는 글(= + - @ 로 시작)은 앞에 작은따옴표를 붙인다 */
  const cell = (v) => { if (v === null || v === undefined) return ''; let s = String(v); if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = '\'' + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const csv = (rows) => '\uFEFF' + rows.map((r) => r.map(cell).join(',')).join('\r\n');
  root.STATS = { desc, score, area, alpha, dist, median, csv, num };
})(typeof window === 'undefined' ? globalThis : window);
