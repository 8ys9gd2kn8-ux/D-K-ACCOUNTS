/* D&K BI engine: pure calculation functions, no screen code, no data access.
   Every function is covered by known-answer tests (bi-engine.test.js). */
(function (root) {
  'use strict';
  const BI = {};
  const isNum = v => typeof v === 'number' && isFinite(v);
  const clean = a => (a || []).filter(isNum);

  /* ---------- 1. Descriptive statistics ---------- */
  const sum = a => a.reduce((s, v) => s + v, 0);
  const mean = a => { a = clean(a); return a.length ? sum(a) / a.length : null; };
  const wmean = (x, w) => { let sw = 0, sx = 0; for (let i = 0; i < x.length; i++) if (isNum(x[i]) && isNum(w[i])) { sw += w[i]; sx += w[i] * x[i]; } return sw ? sx / sw : null; };
  const median = a => { a = clean(a).sort((p, q) => p - q); const n = a.length; if (!n) return null; return n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2; };
  const mode = a => { a = clean(a); const c = new Map(); a.forEach(v => c.set(v, (c.get(v) || 0) + 1)); let m = 0; c.forEach(v => { if (v > m) m = v; }); if (m < 2) return { values: [], count: m }; return { values: [...c].filter(([, v]) => v === m).map(([k]) => k).sort((p, q) => p - q), count: m }; };
  const range = a => { a = clean(a); return a.length ? Math.max(...a) - Math.min(...a) : null; };
  const varP = a => { a = clean(a); const n = a.length; if (!n) return null; const m = mean(a); return sum(a.map(v => (v - m) ** 2)) / n; };
  const varS = a => { a = clean(a); const n = a.length; if (n < 2) return null; const m = mean(a); return sum(a.map(v => (v - m) ** 2)) / (n - 1); };
  const sdP = a => { const v = varP(a); return v == null ? null : Math.sqrt(v); };
  const sdS = a => { const v = varS(a); return v == null ? null : Math.sqrt(v); };
  const cv = (a, sample = true) => { const m = mean(a), s = sample ? sdS(a) : sdP(a); return m && s != null ? s / m * 100 : null; };
  const quantile = (a, q) => { a = clean(a).sort((p, r) => p - r); const n = a.length; if (!n) return null; const pos = (n - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos); return a[lo] + (a[hi] - a[lo]) * (pos - lo); };
  const outliers = a => { const q1 = quantile(a, .25), q3 = quantile(a, .75); if (q1 == null) return { low: null, high: null, items: [] }; const i = q3 - q1, lo = q1 - 1.5 * i, hi = q3 + 1.5 * i; return { low: lo, high: hi, items: clean(a).filter(v => v < lo || v > hi) }; };
  BI.desc = { sum, mean, wmean, median, mode, range, varP, varS, sdP, sdS, cv, quantile, outliers };
  BI.describe = a => { a = clean(a); return { n: a.length, mean: mean(a), median: median(a), mode: mode(a), min: a.length ? Math.min(...a) : null, max: a.length ? Math.max(...a) : null, range: range(a), varSample: varS(a), sdSample: sdS(a), varPop: varP(a), sdPop: sdP(a), cv: cv(a), outliers: outliers(a) }; };

  /* ---------- special functions ---------- */
  function lgamma(x) {
    const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
    let y = x, t = x + 5.5; t -= (x + .5) * Math.log(t); let s = 1.000000000190015;
    for (let j = 0; j < 6; j++) s += c[j] / ++y; return -t + Math.log(2.5066282746310005 * s / x);
  }
  function gammaP(a, x) { // regularised lower incomplete gamma
    if (x <= 0) return 0; const gln = lgamma(a);
    if (x < a + 1) { let ap = a, del = 1 / a, s = del; for (let n = 0; n < 500; n++) { ap++; del *= x / ap; s += del; if (Math.abs(del) < Math.abs(s) * 1e-16) break; } return s * Math.exp(-x + a * Math.log(x) - gln); }
    let b = x + 1 - a, c = 1 / 1e-300, d = 1 / b, h = d;
    for (let i = 1; i < 500; i++) { const an = -i * (i - a); b += 2; d = an * d + b; if (Math.abs(d) < 1e-300) d = 1e-300; c = b + an / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-16) break; }
    return 1 - Math.exp(-x + a * Math.log(x) - gln) * h;
  }
  function betacf(a, b, x) {
    const qab = a + b, qap = a + 1, qam = a - 1; let c = 1, d = 1 - qab * x / qap; if (Math.abs(d) < 1e-300) d = 1e-300; d = 1 / d; let h = d;
    for (let m = 1; m <= 500; m++) { const m2 = 2 * m; let aa = m * (b - m) * x / ((qam + m2) * (a + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; h *= d * c;
      aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2)); d = 1 + aa * d; if (Math.abs(d) < 1e-300) d = 1e-300; c = 1 + aa / c; if (Math.abs(c) < 1e-300) c = 1e-300; d = 1 / d; const del = d * c; h *= del; if (Math.abs(del - 1) < 1e-15) break; }
    return h;
  }
  function betaI(a, b, x) { // regularised incomplete beta
    if (x <= 0) return 0; if (x >= 1) return 1;
    const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
    return x < (a + 1) / (a + b + 2) ? bt * betacf(a, b, x) / a : 1 - bt * betacf(b, a, 1 - x) / b;
  }
  const normCdf = z => z === 0 ? .5 : (z > 0 ? 1 - .5 * (1 - gammaP(.5, z * z / 2)) : .5 * (1 - gammaP(.5, z * z / 2)));
  const normPdf = (x, mu = 0, sd = 1) => Math.exp(-.5 * ((x - mu) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));
  function normInv(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239],
      b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572],
      c = [-.007784894002430293, -.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783],
      d = [.007784695709041462, .3224671290700398, 2.445134137142996, 3.754408661907416];
    let x; if (p < .02425) { const q = Math.sqrt(-2 * Math.log(p)); x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else if (p > 1 - .02425) { const q = Math.sqrt(-2 * Math.log(1 - p)); x = -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    else { const q = p - .5, r = q * q; x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1); }
    for (let i = 0; i < 2; i++) { const e = normCdf(x) - p, u = e * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2); x = x - u / (1 + x * u / 2); }
    return x;
  }
  const tCdf = (t, df) => { const x = df / (df + t * t), p = .5 * betaI(df / 2, .5, x); return t > 0 ? 1 - p : p; };
  const tPdf = (t, df) => Math.exp(lgamma((df + 1) / 2) - lgamma(df / 2)) / Math.sqrt(df * Math.PI) * Math.pow(1 + t * t / df, -(df + 1) / 2);
  function tInv(p, df) { let lo = -1e3, hi = 1e3; for (let i = 0; i < 200; i++) { const mid = (lo + hi) / 2; if (tCdf(mid, df) < p) lo = mid; else hi = mid; } return (lo + hi) / 2; }
  BI.special = { lgamma, gammaP, betaI, normCdf, normPdf, normInv, tCdf, tPdf, tInv };

  /* ---------- 2. Correlation ---------- */
  function pairs(x, y) { const X = [], Y = []; for (let i = 0; i < Math.min(x.length, y.length); i++) if (isNum(x[i]) && isNum(y[i])) { X.push(x[i]); Y.push(y[i]); } return [X, Y]; }
  function pearson(x0, y0) {
    const [x, y] = pairs(x0, y0), n = x.length; if (n < 3) return { n, r: null, r2: null, p: null, note: 'Needs at least 3 paired observations.' };
    const sx = sum(x), sy = sum(y), sxy = sum(x.map((v, i) => v * y[i])), sxx = sum(x.map(v => v * v)), syy = sum(y.map(v => v * v));
    const den = Math.sqrt((n * sxx - sx * sx) * (n * syy - sy * sy)); if (!den) return { n, r: null, r2: null, p: null, note: 'One of the variables does not vary, so a correlation cannot be calculated.' };
    const r = Math.max(-1, Math.min(1, (n * sxy - sx * sy) / den)), t = r * Math.sqrt((n - 2) / Math.max(1e-300, 1 - r * r)), p = Math.abs(r) === 1 ? 0 : 2 * (1 - tCdf(Math.abs(t), n - 2));
    return { n, r, r2: r * r * 100, t, df: n - 2, p, strength: corrStrength(r) };
  }
  function corrStrength(r) { const a = Math.abs(r); return a >= .8 ? 'very strong' : a >= .6 ? 'strong' : a >= .4 ? 'moderate' : a >= .2 ? 'weak' : 'very weak or none'; }
  function ranks(a) { const idx = a.map((v, i) => [v, i]).sort((p, q) => p[0] - q[0]), r = new Array(a.length); let i = 0; while (i < idx.length) { let j = i; while (j + 1 < idx.length && idx[j + 1][0] === idx[i][0]) j++; const avg = (i + j) / 2 + 1; for (let k = i; k <= j; k++) r[idx[k][1]] = avg; i = j + 1; } return r; }
  function spearman(x0, y0) {
    const [x, y] = pairs(x0, y0), n = x.length; if (n < 3) return { n, rs: null, note: 'Needs at least 3 paired observations.' };
    const rx = ranks(x), ry = ranks(y), pr = pearson(rx, ry), d2 = sum(rx.map((v, i) => (v - ry[i]) ** 2)), ties = new Set(x).size < n || new Set(y).size < n;
    return { n, rs: pr.r, rsClassic: 1 - 6 * d2 / (n * (n * n - 1)), ties, p: pr.p, strength: pr.r == null ? null : corrStrength(pr.r) };
  }
  BI.corr = { pearson, spearman, ranks, strength: corrStrength };

  /* ---------- 3. Regression ---------- */
  function simpleReg(x0, y0) {
    const [x, y] = pairs(x0, y0), n = x.length; if (n < 3) return { n, ok: false, note: 'Needs at least 3 paired observations.' };
    const sx = sum(x), sy = sum(y), sxy = sum(x.map((v, i) => v * y[i])), sxx = sum(x.map(v => v * v)), den = n * sxx - sx * sx;
    if (!den) return { n, ok: false, note: 'X does not vary, so a line cannot be fitted.' };
    const b = (n * sxy - sx * sy) / den, a = sy / n - b * sx / n, fit = x.map(v => a + b * v), res = y.map((v, i) => v - fit[i]), sse = sum(res.map(v => v * v)), my = sy / n, sst = sum(y.map(v => (v - my) ** 2)), r2 = sst ? 1 - sse / sst : null;
    const s2 = n > 2 ? sse / (n - 2) : null, mx = sx / n, sxxc = sum(x.map(v => (v - mx) ** 2)), seB = s2 != null ? Math.sqrt(s2 / sxxc) : null, tB = seB ? b / seB : null, pB = tB != null ? 2 * (1 - tCdf(Math.abs(tB), n - 2)) : null;
    return { ok: true, n, a, b, r2, r2pct: r2 == null ? null : r2 * 100, se: s2 != null ? Math.sqrt(s2) : null, seB, tB, pB, fitted: fit, residuals: res, xmin: Math.min(...x), xmax: Math.max(...x), predict: v => ({ y: a + b * v, extrapolated: v < Math.min(...x) || v > Math.max(...x) }) };
  }
  function solve(A, B) { // Gaussian elimination with partial pivoting
    const n = A.length, M = A.map((r, i) => [...r, B[i]]);
    for (let c = 0; c < n; c++) { let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r; if (Math.abs(M[p][c]) < 1e-12) return null; [M[c], M[p]] = [M[p], M[c]];
      for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; } }
    const x = new Array(n); for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; } return x;
  }
  function multiReg(X, y) { // X: rows of predictors (no intercept column)
    const rows = []; for (let i = 0; i < y.length; i++) if (isNum(y[i]) && X[i] && X[i].every(isNum)) rows.push(i);
    const n = rows.length, k = X[0] ? X[0].length : 0; if (n < k + 3) return { ok: false, n, note: 'Needs at least ' + (k + 3) + ' complete observations for ' + k + ' predictors.' };
    const D = rows.map(i => [1, ...X[i]]), Y = rows.map(i => y[i]), p = k + 1;
    const XtX = Array.from({ length: p }, (_, r) => Array.from({ length: p }, (_, c) => sum(D.map(row => row[r] * row[c])))), XtY = Array.from({ length: p }, (_, r) => sum(D.map((row, i) => row[r] * Y[i])));
    const beta = solve(XtX, XtY); if (!beta) return { ok: false, n, note: 'The predictors move together too closely (or one does not vary), so separate effects cannot be estimated.' };
    const fit = D.map(row => sum(row.map((v, j) => v * beta[j]))), res = Y.map((v, i) => v - fit[i]), sse = sum(res.map(v => v * v)), my = mean(Y), sst = sum(Y.map(v => (v - my) ** 2)), r2 = sst ? 1 - sse / sst : null;
    return { ok: true, n, k, coef: beta, r2, adjR2: r2 == null ? null : 1 - (1 - r2) * (n - 1) / (n - k - 1), se: Math.sqrt(sse / (n - k - 1)), fitted: fit, residuals: res, predict: v => beta[0] + sum(v.map((x, j) => x * beta[j + 1])) };
  }
  BI.reg = { simple: simpleReg, multiple: multiReg };

  /* ---------- 4. Time series ---------- */
  function movingAvg(y, k) { // centred; for even k uses the 2 x k centred average
    const n = y.length, out = new Array(n).fill(null); if (k < 1 || k > n) return out;
    if (k % 2) { const h = (k - 1) / 2; for (let i = h; i < n - h; i++) out[i] = mean(y.slice(i - h, i + h + 1)); }
    else { const h = k / 2; for (let i = h; i < n - h; i++) out[i] = (sum(y.slice(i - h, i + h)) + sum(y.slice(i - h + 1, i + h + 1))) / (2 * k); }
    return out;
  }
  function trendLS(y) { // least squares with coded time so that sum(t) = 0
    const n = y.length; if (n < 2) return null; const t = y.map((_, i) => n % 2 ? i - (n - 1) / 2 : 2 * (i - (n - 1) / 2)), st2 = sum(t.map(v => v * v)), a = sum(y) / n, b = sum(t.map((v, i) => v * y[i])) / st2, step = n % 2 ? 1 : 2;
    return { a, b, t, fitted: t.map(v => a + b * v), forecast: h => a + b * (t[n - 1] + step * h), step };
  }
  function seasonalIndices(y, period, model = 'multiplicative') {
    const n = y.length; if (period < 2 || n < period * 2) return { ok: false, note: 'Needs at least two full cycles (' + period * 2 + ' observations) to measure seasonality.' };
    const ma = movingAvg(y, period), ratio = y.map((v, i) => ma[i] == null ? null : (model === 'multiplicative' ? (ma[i] ? v / ma[i] : null) : v - ma[i])), buckets = Array.from({ length: period }, () => []);
    ratio.forEach((r, i) => { if (r != null) buckets[i % period].push(r); });
    if (buckets.some(b => !b.length)) return { ok: false, note: 'Not enough data in every season.' };
    let raw = buckets.map(b => mean(b)); const adj = model === 'multiplicative' ? 1 / mean(raw) : 0, shift = model === 'multiplicative' ? 0 : mean(raw);
    const idx = model === 'multiplicative' ? raw.map(v => v * adj) : raw.map(v => v - shift);
    return { ok: true, model, period, index: idx, percent: model === 'multiplicative' ? idx.map(v => v * 100) : null, counts: buckets.map(b => b.length) };
  }
  function decompose(y, period, model = 'multiplicative') {
    const si = seasonalIndices(y, period, model); if (!si.ok) return si; const trend = movingAvg(y, period), seas = y.map((_, i) => si.index[i % period]);
    const irr = y.map((v, i) => trend[i] == null ? null : model === 'multiplicative' ? v / (trend[i] * seas[i]) : v - trend[i] - seas[i]);
    return { ok: true, model, trend, seasonal: seas, irregular: irr, index: si.index };
  }
  function ses(y, alpha) { const f = [y[0]]; for (let i = 1; i < y.length; i++) f.push(alpha * y[i - 1] + (1 - alpha) * f[i - 1]); const level = alpha * y[y.length - 1] + (1 - alpha) * f[f.length - 1]; return { alpha, fitted: f, level, forecast: h => level }; }
  function holt(y, alpha, beta) { let l = y[0], b = y[1] - y[0]; const f = [y[0]]; for (let i = 1; i < y.length; i++) { f.push(l + b); const ln = alpha * y[i] + (1 - alpha) * (l + b); b = beta * (ln - l) + (1 - beta) * b; l = ln; } return { alpha, beta, fitted: f, level: l, trend: b, forecast: h => l + h * b }; }
  function holtWinters(y, period, alpha, beta, gamma, model = 'additive') {
    const n = y.length; if (n < period * 2) return null; const mul = model === 'multiplicative';
    const m1 = mean(y.slice(0, period)), m2 = mean(y.slice(period, 2 * period)); let l = m1, b = (m2 - m1) / period; const s = [];
    for (let i = 0; i < period; i++) s.push(mul ? (m1 ? y[i] / m1 : 1) : y[i] - m1);
    const f = []; for (let i = 0; i < n; i++) { const si = s[i % period]; f.push(mul ? (l + b) * si : l + b + si); if (i < period) { /* seed cycle: keep seeds */ } const v = y[i]; const ln = alpha * (mul ? (si ? v / si : v) : v - si) + (1 - alpha) * (l + b); const bn = beta * (ln - l) + (1 - beta) * b; s[i % period] = gamma * (mul ? (ln ? v / ln : si) : v - ln) + (1 - gamma) * si; l = ln; b = bn; }
    return { alpha, beta, gamma, model, period, fitted: f, level: l, trend: b, season: s.slice(), n, forecast: h => { const si = s[(n + h - 1) % period]; return mul ? (l + h * b) * si : l + h * b + si; } };
  }
  function accuracy(actual, fc) {
    let n = 0, ae = 0, se = 0, ap = 0, np = 0, skipped = 0; for (let i = 0; i < actual.length; i++) { if (!isNum(actual[i]) || !isNum(fc[i])) continue; const e = actual[i] - fc[i]; n++; ae += Math.abs(e); se += e * e; if (actual[i] !== 0) { ap += Math.abs(e / actual[i]); np++; } else skipped++; }
    return n ? { n, mae: ae / n, mse: se / n, rmse: Math.sqrt(se / n), mape: np ? 100 * ap / np : null, mapeSkippedZeros: skipped } : { n: 0, mae: null, mse: null, rmse: null, mape: null, mapeSkippedZeros: 0 };
  }
  function optimise(y, build, grid) { // pick parameters with the lowest in-sample SSE
    let best = null; (function rec(i, cur) { if (i === grid.length) { const m = build(...cur); if (!m) return; const e = accuracy(y.slice(1), m.fitted.slice(1)); if (e.n && (!best || e.mse < best.mse)) best = { params: cur.slice(), mse: e.mse, model: m }; return; } grid[i].forEach(v => rec(i + 1, [...cur, v])); })(0, []); return best;
  }
  const G = [.1, .2, .3, .4, .5, .6, .7, .8, .9];
  function forecastSeries(y, opts = {}) {
    const n = y.length, h = opts.h || 7, period = opts.period || 0, out = { n, models: [], notes: [] };
    if (n < 8) { out.reliable = false; out.notes.push('Only ' + n + ' observations. At least 8 are needed before a forecast means anything.'); return out; }
    const cand = [];
    const o1 = optimise(y, (a) => ses(y, a), [G]); if (o1) cand.push({ name: 'Exponential smoothing', ...o1 });
    const o2 = optimise(y, (a, b) => holt(y, a, b), [G, [.1, .2, .3, .5]]); if (o2) cand.push({ name: 'Holt trend', ...o2 });
    if (period > 1 && n >= period * 2) { let mode = opts.model || 'additive'; if (mode === 'multiplicative' && Math.min(...y) <= 0) { mode = 'additive'; out.notes.push('Multiplicative seasonality needs every value above zero; the additive version was used instead.'); } opts = { ...opts, model: mode }; let bestHW = null; [.1, .3, .5, .7].forEach(a => [.05, .1, .3].forEach(b => [.1, .3, .5].forEach(g => { const m = holtWinters(y, period, a, b, g, mode); if (!m) return; const e = accuracy(y.slice(period), m.fitted.slice(period)); if (e.n && (!bestHW || e.mse < bestHW.mse)) bestHW = { params: [a, b, g], mse: e.mse, model: m }; }))); if (bestHW) cand.push({ name: 'Holt-Winters (' + mode + ')', ...bestHW }); } else if (period > 1) out.notes.push('Holt-Winters needs at least two full cycles (' + period * 2 + ' observations). You have ' + n + '.');
    const lt = trendLS(y); if (lt) cand.push({ name: 'Linear trend', params: [], model: { fitted: lt.fitted, forecast: lt.forecast }, mse: accuracy(y, lt.fitted).mse });
    const k = Math.min(opts.maPeriod || 7, n); cand.push({ name: 'Moving average (' + k + ')', params: [k], model: { fitted: y.map((_, i) => i < k ? y[i] : mean(y.slice(i - k, i))), forecast: () => mean(y.slice(n - k)) }, mse: accuracy(y.slice(k), y.map((_, i) => i < k ? y[i] : mean(y.slice(i - k, i))).slice(k)).mse });
    // honest comparison: hold out the last 20% (at least 3 points) and score each model on it
    const hold = Math.max(3, Math.floor(n * .2)), tr = y.slice(0, n - hold), te = y.slice(n - hold);
    cand.forEach(c => { let m = null; try { if (c.name === 'Exponential smoothing') m = ses(tr, c.params[0]); else if (c.name === 'Holt trend') m = holt(tr, c.params[0], c.params[1]); else if (c.name.startsWith('Holt-Winters')) m = holtWinters(tr, period, ...c.params, opts.model || 'additive'); else if (c.name === 'Linear trend') { const l = trendLS(tr); m = { forecast: l.forecast }; } else m = { forecast: () => mean(tr.slice(-c.params[0])) }; } catch (e) { m = null; }
      c.holdout = m ? accuracy(te, te.map((_, i) => m.forecast(i + 1))) : null; });
    cand.sort((a, b) => ((a.holdout && a.holdout.rmse != null) ? a.holdout.rmse : 1e18) - ((b.holdout && b.holdout.rmse != null) ? b.holdout.rmse : 1e18));
    const best = (opts.force && cand.find(c => c.name.startsWith(opts.force))) || cand[0], resid = accuracy(y.slice(1), best.model.fitted.slice(1)), sd = resid.rmse || 0, z = normInv(.975);
    out.best = best.name; out.holdoutPoints = hold; out.accuracy = best.holdout; out.models = cand.map(c => ({ name: c.name, params: c.params, holdout: c.holdout }));
    out.forecast = Array.from({ length: h }, (_, i) => { const v = best.model.forecast(i + 1), w = z * sd * Math.sqrt(i + 1); return { h: i + 1, value: v, low: v - w, high: v + w }; });
    out.reliable = n >= 14 && best.holdout && best.holdout.mape != null && best.holdout.mape < 50;
    if (!out.reliable) out.notes.push('Treat as a rough guide: ' + (n < 14 ? 'fewer than 14 observations' : 'the model missed the held-back data by a wide margin') + '.');
    out.notes.push('The range is a rough 95% band built from past model errors; real outcomes can fall outside it.');
    return out;
  }
  BI.ts = { movingAvg, trendLS, seasonalIndices, decompose, ses, holt, holtWinters, accuracy, forecastSeries };

  /* ---------- 5. Hypothesis testing ---------- */
  function pval(stat, dist, df, tail) { const c = dist === 'z' ? normCdf(stat) : tCdf(stat, df); return tail === 'two' ? 2 * Math.min(c, 1 - c) : tail === 'right' ? 1 - c : c; }
  function finish(o, alpha, dist, df, tail) {
    o.alpha = alpha; o.tail = tail; o.p = pval(o.stat, dist, df, tail); o.reject = o.p < alpha;
    const crit = dist === 'z' ? (tail === 'two' ? normInv(1 - alpha / 2) : normInv(1 - alpha)) : (tail === 'two' ? tInv(1 - alpha / 2, df) : tInv(1 - alpha, df));
    o.critical = tail === 'two' ? [-crit, crit] : tail === 'right' ? [crit] : [-crit]; o.decision = o.reject ? 'Reject H0' : 'Do not reject H0'; return o;
  }
  function zTest(sample, mu0, sigma, o = {}) { const a = clean(sample), n = a.length, alpha = o.alpha || .05, tail = o.tail || 'two'; if (n < 2 || !(sigma > 0)) return { ok: false, note: 'Needs at least 2 observations and a known sigma above 0.' }; const m = mean(a), se = sigma / Math.sqrt(n), r = { ok: true, test: 'One-sample Z', n, mean: m, se, stat: (m - mu0) / se }; finish(r, alpha, 'z', null, tail); const zc = normInv(1 - alpha / 2); r.ci = [m - zc * se, m + zc * se]; return r; }
  function tOne(sample, mu0, o = {}) { const a = clean(sample), n = a.length, alpha = o.alpha || .05, tail = o.tail || 'two'; if (n < 2) return { ok: false, note: 'Needs at least 2 observations.' }; const m = mean(a), s = sdS(a); if (!s) return { ok: false, note: 'All values are identical.' }; const se = s / Math.sqrt(n), df = n - 1, r = { ok: true, test: 'One-sample t', n, df, mean: m, sd: s, se, stat: (m - mu0) / se }; finish(r, alpha, 't', df, tail); const tc = tInv(1 - alpha / 2, df); r.ci = [m - tc * se, m + tc * se]; return r; }
  function tInd(a0, b0, o = {}) {
    const a = clean(a0), b = clean(b0), alpha = o.alpha || .05, tail = o.tail || 'two', pooled = !!o.pooled; if (a.length < 2 || b.length < 2) return { ok: false, note: 'Each group needs at least 2 observations.' };
    const m1 = mean(a), m2 = mean(b), v1 = varS(a), v2 = varS(b), n1 = a.length, n2 = b.length; let se, df;
    if (pooled) { const sp = ((n1 - 1) * v1 + (n2 - 1) * v2) / (n1 + n2 - 2); se = Math.sqrt(sp * (1 / n1 + 1 / n2)); df = n1 + n2 - 2; } else { se = Math.sqrt(v1 / n1 + v2 / n2); df = (v1 / n1 + v2 / n2) ** 2 / ((v1 / n1) ** 2 / (n1 - 1) + (v2 / n2) ** 2 / (n2 - 1)); }
    if (!se) return { ok: false, note: 'Both groups have no variation.' }; const r = { ok: true, test: pooled ? 'Independent t (pooled variance)' : 'Independent t (Welch)', n1, n2, mean1: m1, mean2: m2, diff: m1 - m2, se, df, stat: (m1 - m2) / se }; finish(r, alpha, 't', df, tail); const tc = tInv(1 - alpha / 2, df); r.ci = [r.diff - tc * se, r.diff + tc * se]; return r;
  }
  function tPaired(a0, b0, o = {}) { const d = []; for (let i = 0; i < Math.min(a0.length, b0.length); i++) if (isNum(a0[i]) && isNum(b0[i])) d.push(a0[i] - b0[i]); const r = tOne(d, 0, o); if (r.ok) { r.test = 'Paired t'; r.pairs = d.length; } return r; }
  function propZ(x, n, p0, o = {}) { const alpha = o.alpha || .05, tail = o.tail || 'two'; if (!(n > 0) || !(p0 > 0 && p0 < 1)) return { ok: false, note: 'Needs n > 0 and a hypothesised proportion between 0 and 1.' }; const ph = x / n, se = Math.sqrt(p0 * (1 - p0) / n), r = { ok: true, test: 'One-proportion Z', n, x, pHat: ph, se, stat: (ph - p0) / se, warn: n * p0 < 5 || n * (1 - p0) < 5 ? 'Sample is small for this test (np or n(1-p) below 5).' : null }; finish(r, alpha, 'z', null, tail); return r; }
  function twoPropZ(x1, n1, x2, n2, o = {}) { const alpha = o.alpha || .05, tail = o.tail || 'two'; if (!(n1 > 0 && n2 > 0)) return { ok: false, note: 'Both groups need observations.' }; const p1 = x1 / n1, p2 = x2 / n2, pp = (x1 + x2) / (n1 + n2), se = Math.sqrt(pp * (1 - pp) * (1 / n1 + 1 / n2)); if (!se) return { ok: false, note: 'No variation.' }; const r = { ok: true, test: 'Two-proportion Z', p1, p2, diff: p1 - p2, se, stat: (p1 - p2) / se }; finish(r, alpha, 'z', null, tail); return r; }
  function ciMean(sample, level = .95, sigma) { const a = clean(sample), n = a.length; if (n < 2) return null; const m = mean(a); if (sigma > 0) { const z = normInv(1 - (1 - level) / 2), se = sigma / Math.sqrt(n); return { method: 'Z', n, mean: m, low: m - z * se, high: m + z * se, margin: z * se }; } const s = sdS(a), t = tInv(1 - (1 - level) / 2, n - 1), se = s / Math.sqrt(n); return { method: 't', n, df: n - 1, mean: m, low: m - t * se, high: m + t * se, margin: t * se }; }
  function ciProp(x, n, level = .95) { if (!(n > 0)) return null; const z = normInv(1 - (1 - level) / 2), p = x / n, d = 1 + z * z / n, c = (p + z * z / (2 * n)) / d, h = z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n)) / d; return { method: 'Wilson', n, p, low: c - h, high: c + h }; }
  BI.test = { z: zTest, tOne, tInd, tPaired, propZ, twoPropZ, ciMean, ciProp };

  /* ---------- 6 & 7. Probability and distributions ---------- */
  const prob = { basic: (fav, total) => total > 0 ? fav / total : null, union: (a, b, ab) => a + b - ab, indep: (a, b) => a * b, dep: (a, bGivenA) => a * bGivenA, cond: (ab, b) => b > 0 ? ab / b : null,
    isIndependent: (pa, pb, pab, tol = 0.05) => Math.abs(pab - pa * pb) <= tol * Math.max(pa * pb, 1e-9) };
  const lchoose = (n, k) => lgamma(n + 1) - lgamma(k + 1) - lgamma(n - k + 1);
  const binom = { pmf: (x, n, p) => (x < 0 || x > n || x % 1) ? 0 : p === 0 ? (x === 0 ? 1 : 0) : p === 1 ? (x === n ? 1 : 0) : Math.exp(lchoose(n, x) + x * Math.log(p) + (n - x) * Math.log(1 - p)), cdf: (x, n, p) => { let s = 0; for (let i = 0; i <= Math.min(n, Math.floor(x)); i++) s += binom.pmf(i, n, p); return Math.min(1, s); }, mean: (n, p) => n * p, sd: (n, p) => Math.sqrt(n * p * (1 - p)) };
  const pois = { pmf: (x, l) => (x < 0 || x % 1) ? 0 : Math.exp(-l + x * Math.log(l) - lgamma(x + 1)), cdf: (x, l) => { let s = 0; for (let i = 0; i <= Math.floor(x); i++) s += pois.pmf(i, l); return Math.min(1, s); }, mean: l => l, variance: l => l };
  const normal = { z: (x, mu, sd) => (x - mu) / sd, cdf: (x, mu, sd) => normCdf((x - mu) / sd), pdf: normPdf, between: (a, b, mu, sd) => normCdf((b - mu) / sd) - normCdf((a - mu) / sd) };
  function normalityCheck(a) { a = clean(a); const n = a.length; if (n < 8) return { ok: false, note: 'Needs at least 8 observations to judge normality.' }; const m = mean(a), s = sdP(a); if (!s) return { ok: false, note: 'No variation.' }; const sk = mean(a.map(v => ((v - m) / s) ** 3)), ku = mean(a.map(v => ((v - m) / s) ** 4)) - 3; const jb = n / 6 * (sk * sk + ku * ku / 4), p = 1 - gammaP(1, jb / 2); return { ok: true, n, skew: sk, excessKurtosis: ku, jarqueBera: jb, p, looksNormal: p > .05 && Math.abs(sk) < 1, note: p > .05 ? 'No strong evidence against normality.' : 'The data do not look normal; normal-curve probabilities may mislead.' }; }
  function expectation(xs, ps) { const tot = sum(ps); if (Math.abs(tot - 1) > 1e-9) return { ok: false, note: 'Probabilities must add to 1 (they add to ' + tot + ').' }; const e = sum(xs.map((x, i) => x * ps[i])), v = sum(xs.map((x, i) => (x - e) ** 2 * ps[i])), e2 = sum(xs.map((x, i) => x * x * ps[i])); return { ok: true, mean: e, variance: v, varianceShortcut: e2 - e * e, sd: Math.sqrt(v) }; }
  BI.prob = prob; BI.dist = { binom, pois, normal, normalityCheck, expectation };

  /* ---------- 8. Sampling and estimation ---------- */
  BI.sampling = { se: (sigma, n) => sigma / Math.sqrt(n), varMean: (sigma2, n, N) => N ? sigma2 / n * ((N - n) / (N - 1)) : sigma2 / n, zMean: (xbar, mu, sigma, n) => (xbar - mu) / (sigma / Math.sqrt(n)), sampleMeans: (a, size, reps, rng = Math.random) => { a = clean(a); const out = []; for (let r = 0; r < reps; r++) { let s = 0; for (let i = 0; i < size; i++) s += a[Math.floor(rng() * a.length)]; out.push(s / size); } return out; } };

  /* ---------- Business formulas ---------- */
  const div = (a, b) => (isNum(a) && isNum(b) && b !== 0) ? a / b : null;
  const pct = (a, b) => { const v = div(a, b); return v == null ? null : v * 100; };
  function abc(items, thr = { a: 80, b: 95 }) { const L = items.map(o => ({ ...o, value: +o.value || 0 })).sort((p, q) => q.value - p.value), tot = sum(L.map(o => o.value)); let cum = 0; return L.map(o => { const before = tot ? cum / tot * 100 : 100; cum += o.value; const after = tot ? cum / tot * 100 : 100; return { ...o, share: tot ? o.value / tot * 100 : 0, cumPct: after, class: before < thr.a ? 'A' : before < thr.b ? 'B' : 'C' }; }); }
  function rfm(customers, today, dayDiff) { // customers: [{id, last, orders, spend}]
    const q = (vals, v, rev) => { const s = clean(vals).sort((a, b) => a - b); if (!s.length) return 3; const r = s.filter(x => x <= v).length / s.length; const sc = Math.min(5, Math.max(1, Math.ceil(r * 5))); return rev ? 6 - sc : sc; };
    const rec = customers.map(c => dayDiff(today, c.last)), fr = customers.map(c => c.orders), mo = customers.map(c => c.spend);
    return customers.map((c, i) => { const R = q(rec, rec[i], true), F = q(fr, fr[i]), M = q(mo, mo[i]); const seg = R >= 4 && F >= 4 ? 'Champions' : R >= 3 && F >= 3 ? 'Loyal' : R >= 4 && F <= 2 ? 'New or promising' : R <= 2 && F >= 3 ? 'At risk' : R <= 2 && F <= 2 ? 'Lost or low value' : 'Needs attention'; return { ...c, recencyDays: rec[i], R, F, M, segment: seg }; });
  }
  function basket(baskets, o = {}) {
    const T = baskets.length, minS = o.minSupport ?? .01, minC = o.minConfidence ?? .1, minL = o.minLift ?? 1, cnt = new Map(), pc = new Map(), sets = baskets.map(b => [...new Set(b)]);
    sets.forEach(b => { b.forEach(i => cnt.set(i, (cnt.get(i) || 0) + 1)); for (let i = 0; i < b.length; i++) for (let j = 0; j < b.length; j++) if (i !== j) { const k = b[i] + '\u0001' + b[j]; pc.set(k, (pc.get(k) || 0) + 1); } });
    const out = []; pc.forEach((c, k) => { const [a, b] = k.split('\u0001'), sab = c / T, conf = c / cnt.get(a), lift = conf / (cnt.get(b) / T); if (sab >= minS && conf >= minC && lift >= minL) out.push({ a, b, together: c, support: sab, confidence: conf, lift }); });
    return { transactions: T, rules: out.sort((p, q) => q.lift - p.lift || q.support - p.support), note: T < 30 ? 'Only ' + T + ' multi-item baskets; rules from so few sales are unreliable.' : '' };
  }
  BI.biz = {
    grossProfit: (rev, cogs) => rev - cogs, gpm: (rev, cogs) => pct(rev - cogs, rev), netProfit: (rev, exp) => rev - exp, npm: (rev, exp) => pct(rev - exp, rev),
    contribution: (price, varCost) => price - varCost, breakEven: (fixed, contrib) => contrib > 0 ? fixed / contrib : null, roi: (gain, cost) => pct(gain, cost), oer: (opex, rev) => pct(opex, rev),
    avgInventory: (o, c) => (o + c) / 2, itr: (cogs, avgInv) => div(cogs, avgInv), dio: (avgInv, cogs, days) => { const v = div(avgInv, cogs); return v == null ? null : v * days; },
    stockoutRate: (events, periods) => pct(events, periods), inventoryAccuracy: (sys, phys) => sys > 0 ? Math.max(0, (1 - Math.abs(sys - phys) / sys) * 100) : null,
    rop: (dailyDemand, lead, safety) => dailyDemand * lead + safety, zService: level => normInv(level), safetyStock: (z, sdDemand, lead) => z * sdDemand * Math.sqrt(lead),
    safetyStockVar: (z, sdDemand, lead, avgDemand, sdLead) => z * Math.sqrt(lead * sdDemand ** 2 + avgDemand ** 2 * sdLead ** 2),
    abc, aov: (rev, orders) => div(rev, orders), purchaseFreq: (orders, customers) => div(orders, customers), retention: (end, newc, start) => pct(end - newc, start), cac: (spend, newc) => div(spend, newc),
    repeatRate: (returning, eligible) => pct(returning, eligible), rfm, basket,
    ctr: (clicks, impr) => pct(clicks, impr), cpc: (spend, clicks) => div(spend, clicks), cpa: (spend, newc) => div(spend, newc), cpi: (spend, inq) => div(spend, inq), roas: (rev, spend) => div(rev, spend), conversion: (orders, visitors) => pct(orders, visitors),
    deliverySuccess: (ok, assigned) => pct(ok, assigned), costPerOrder: (cost, n) => div(cost, n), share: (part, total) => pct(part, total)
  };
  BI.util = { clean, sum, isNum };

  /* ---------- data quality ---------- */
  BI.quality = {
    missingDays(dates, from, to, dayAdd) { const have = new Set(dates), miss = []; for (let d = from, i = 0; d <= to && i < 4000; d = dayAdd(d, 1), i++) if (!have.has(d)) miss.push(d); return miss; },
    duplicates(keys) { const seen = new Set(), dup = new Set(); keys.forEach(k => { if (k == null || k === '') return; if (seen.has(k)) dup.add(k); seen.add(k); }); return [...dup]; }
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = BI; else root.BI = BI;
})(typeof window !== 'undefined' ? window : globalThis);
