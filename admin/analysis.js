/* 통계 검정 계산. 외부 서비스에 자료를 보내지 않고 이 브라우저 안에서만 계산합니다. */
(function (root) {
  'use strict';
  const lg = (x) => { // 로그 감마(Lanczos)
    const c = [676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    if (x < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * x)) - lg(1 - x);
    x -= 1; let a = 0.99999999999980993; const t = x + 7.5; c.forEach((v, i) => { a += v / (x + i + 1); });
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(a);
  };
  function betaI(x, a, b) { // 정규화 불완전 베타
    if (x <= 0) return 0; if (x >= 1) return 1;
    if (x > (a + 1) / (a + b + 2)) return 1 - betaI(1 - x, b, a);
    const F = 1e-300, k = Math.exp(lg(a + b) - lg(a) - lg(b) + a * Math.log(x) + b * Math.log(1 - x)) / a;
    let c = 1, d = 1 - (a + b) * x / (a + 1); d = 1 / (Math.abs(d) < F ? F : d); let h = d;
    for (let m = 1; m < 1000; m += 1) {
      let n = m * (b - m) * x / ((a + 2 * m - 1) * (a + 2 * m));
      d = 1 + n * d; d = 1 / (Math.abs(d) < F ? F : d); c = 1 + n / c; if (Math.abs(c) < F) c = F; h *= d * c;
      n = -(a + m) * (a + b + m) * x / ((a + 2 * m) * (a + 2 * m + 1));
      d = 1 + n * d; d = 1 / (Math.abs(d) < F ? F : d); c = 1 + n / c; if (Math.abs(c) < F) c = F; const e = d * c; h *= e;
      if (Math.abs(e - 1) < 1e-14) break;
    }
    return k * h;
  }
  function gammaQ(a, x) { // 위쪽 불완전 감마
    if (x <= 0) return 1; const k = Math.exp(-x + a * Math.log(x) - lg(a));
    if (x < a + 1) { let s = 1 / a, t = s; for (let n = 1; n < 2000; n += 1) { t *= x / (a + n); s += t; if (t < s * 1e-15) break; } return 1 - s * k; }
    let b = x + 1 - a, c = 1e300, d = 1 / b, h = d;
    for (let i = 1; i < 2000; i += 1) { const an = -i * (i - a); b += 2; d = 1 / (an * d + b); c = b + an / c; const e = d * c; h *= e; if (Math.abs(e - 1) < 1e-15) break; }
    return h * k;
  }
  const pF = (f, a, b) => betaI(b / (b + a * f), b / 2, a / 2);
  const pT = (t, df) => pF(t * t, 1, df);
  const pChi = (x, df) => gammaQ(df / 2, x / 2);
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const vr = (a) => { const m = mean(a); return a.reduce((s, x) => s + (x - m) ** 2, 0) / (a.length - 1); };

  function describe(a) {
    const n = a.length; if (!n) return { n };
    const m = mean(a), sd = n > 1 ? Math.sqrt(vr(a)) : null, o = { n, mean: m, sd, min: Math.min(...a), max: Math.max(...a), skew: null, kurt: null };
    if (n > 3 && sd > 0) { // 표본 왜도·첨도(엑셀·SPSS 와 같은 식)
      const z3 = a.reduce((s, x) => s + ((x - m) / sd) ** 3, 0), z4 = a.reduce((s, x) => s + ((x - m) / sd) ** 4, 0);
      o.skew = n / ((n - 1) * (n - 2)) * z3; o.kurt = n * (n + 1) / ((n - 1) * (n - 2) * (n - 3)) * z4 - 3 * (n - 1) ** 2 / ((n - 2) * (n - 3));
    }
    return o;
  }
  function welchT(a, b) {
    const va = vr(a) / a.length, vb = vr(b) / b.length; if (!(va + vb)) return null;
    const t = (mean(a) - mean(b)) / Math.sqrt(va + vb), df = (va + vb) ** 2 / (va * va / (a.length - 1) + vb * vb / (b.length - 1));
    const sp = Math.sqrt(((a.length - 1) * vr(a) + (b.length - 1) * vr(b)) / (a.length + b.length - 2));
    return { t, df, p: pT(t, df), d: (mean(a) - mean(b)) / sp };
  }
  function welchF(gs) {
    if (gs.some((g) => !vr(g))) return null;
    const k = gs.length, w = gs.map((g) => g.length / vr(g)), W = w.reduce((x, y) => x + y, 0), M = gs.reduce((s, g, i) => s + w[i] * mean(g), 0) / W;
    const L = gs.reduce((s, g, i) => s + (1 - w[i] / W) ** 2 / (g.length - 1), 0);
    const F = gs.reduce((s, g, i) => s + w[i] * (mean(g) - M) ** 2, 0) / (k - 1) / (1 + 2 * (k - 2) / (k * k - 1) * L), df2 = (k * k - 1) / (3 * L);
    const all = [].concat(...gs), G = mean(all), sst = all.reduce((s, x) => s + (x - G) ** 2, 0), ssb = gs.reduce((s, g) => s + g.length * (mean(g) - G) ** 2, 0);
    return { F, df1: k - 1, df2, p: pF(F, k - 1, df2), eta2: ssb / sst };
  }
  function ranks(a) { const s = a.map((v, i) => [v, i]).sort((x, y) => x[0] - y[0]), r = []; let ties = 0; for (let i = 0; i < s.length;) { let j = i; while (j < s.length && s[j][0] === s[i][0]) j += 1; for (let k = i; k < j; k += 1) r[s[k][1]] = (i + j + 1) / 2; ties += (j - i) ** 3 - (j - i); i = j; } return { r, ties }; }
  function kruskal(gs) {
    const all = [].concat(...gs), N = all.length, { r, ties } = ranks(all), c = 1 - ties / (N ** 3 - N); if (!c) return null;
    let i = 0, s = 0; gs.forEach((g) => { let R = 0; g.forEach(() => { R += r[i]; i += 1; }); s += R * R / g.length; });
    const H = (12 / (N * (N + 1)) * s - 3 * (N + 1)) / c; return { H, df: gs.length - 1, p: pChi(H, gs.length - 1) };
  }
  const holm = (ps) => { const o = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]), out = []; let m = 0; o.forEach((x, k) => { m = Math.max(m, Math.min(1, x[0] * (ps.length - k))); out[x[1]] = m; }); return out; };
  function pearson(x, y) {
    const n = x.length; if (n < 4) return null; const mx = mean(x), my = mean(y); let a = 0, b = 0, c = 0; x.forEach((v, i) => { a += (v - mx) * (y[i] - my); b += (v - mx) ** 2; c += (y[i] - my) ** 2; });
    if (!b || !c) return null; const r = Math.max(-1, Math.min(1, a / Math.sqrt(b * c))); return { r, n, p: 1 - r * r < 1e-15 ? 0 : pT(r * Math.sqrt((n - 2) / (1 - r * r)), n - 2) };
  }
  function inverse(A) {
    const n = A.length, M = A.map((r, i) => r.concat(r.map((_, j) => i === j ? 1 : 0)));
    for (let i = 0; i < n; i += 1) { let p = i; for (let j = i + 1; j < n; j += 1) if (Math.abs(M[j][i]) > Math.abs(M[p][i])) p = j; if (Math.abs(M[p][i]) < 1e-10) return null; [M[i], M[p]] = [M[p], M[i]]; const d = M[i][i]; M[i] = M[i].map((v) => v / d); for (let j = 0; j < n; j += 1) if (j !== i) { const f = M[j][i]; M[j] = M[j].map((v, k) => v - f * M[i][k]); } }
    return M.map((r) => r.slice(n));
  }
  function ols(X, y) { // X: 사람마다 예측값 목록. 표준화한 값으로 풀어 계산 오차를 줄인다
    const n = y.length, k = X[0] ? X[0].length : 0; if (n < k + 3) return null;
    const cols = Array.from({ length: k }, (_, j) => X.map((r) => r[j])), mx = cols.map(mean), sx = cols.map((c) => Math.sqrt(vr(c))), my = mean(y), sy = Math.sqrt(vr(y)); if (!sy || sx.some((s) => !s)) return null;
    const Z = X.map((r) => r.map((v, j) => (v - mx[j]) / sx[j])), R = cols.map((_, a) => cols.map((__, b) => Z.reduce((s, r) => s + r[a] * r[b], 0) / (n - 1))), Ri = inverse(R); if (!Ri) return null;
    const ry = cols.map((_, a) => Z.reduce((s, r, i) => s + r[a] * (y[i] - my) / sy, 0) / (n - 1)), beta = Ri.map((r) => r.reduce((s, v, j) => s + v * ry[j], 0));
    const r2 = beta.reduce((s, b, j) => s + b * ry[j], 0), df = n - k - 1, F = r2 / k / ((1 - r2) / df);
    return { n, r2, adj: 1 - (1 - r2) * (n - 1) / df, F, df1: k, df2: df, p: pF(F, k, df), intercept: my - beta.reduce((s, b, j) => s + b * sy / sx[j] * mx[j], 0),
      coef: beta.map((b, j) => { const se = Math.sqrt((1 - r2) / df * Ri[j][j]), t = b / se; return { b: b * sy / sx[j], se: se * sy / sx[j], beta: b, t, p: pT(t, df), vif: Ri[j][j] }; }) };
  }
  function chi2(tb) { // 빈 줄·칸은 빼고 계산
    tb = tb.filter((r) => r.some((v) => v)); if (tb.length < 2) return null; const keep = tb[0].map((_, j) => tb.some((r) => r[j])); tb = tb.map((r) => r.filter((_, j) => keep[j])); if (tb[0].length < 2) return null;
    const R = tb.map((r) => r.reduce((a, b) => a + b, 0)), Cc = tb[0].map((_, j) => tb.reduce((s, r) => s + r[j], 0)), N = R.reduce((a, b) => a + b, 0); let x = 0, low = 0;
    tb.forEach((r, i) => r.forEach((v, j) => { const e = R[i] * Cc[j] / N; if (e < 5) low += 1; x += (v - e) ** 2 / e; })); const df = (R.length - 1) * (Cc.length - 1);
    return { x, df, p: pChi(x, df), v: Math.sqrt(x / N / Math.min(R.length - 1, Cc.length - 1)), n: N, low: low / (R.length * Cc.length) };
  }
  root.ANALYSIS = { describe, welchT, welchF, kruskal, holm, pearson, ols, chi2, pF, pT, pChi };
})(typeof window === 'undefined' ? globalThis : window);
