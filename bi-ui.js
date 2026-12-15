/* D&K Business Intelligence page (Release 1). Reads the app's own data (S, WO, sb) and the new bi_* tables.
   All numbers come from bi-engine.js or from the app's own helpers. Nothing here is sample data. */
(function () {
  'use strict';
  const B = window.BI, PAL = ['#8b1e3f', '#c9a227', '#2b7a78', '#3b5b92', '#c0562f', '#6b8e23', '#7a4e9c', '#555555'];
  const V = { tab: 'overview', pre: '30', from: '', to: '', grain: 'day', chan: 'all', item: '', data: null, loading: false, err: '', at: 0, sel: null, ctype: {}, mkt: null };
  const TABS = [['overview', 'Overview', 'all'], ['sales', 'Sales', 'sales'], ['inventory', 'Inventory', 'inv'], ['customers', 'Customers', 'sens'], ['finance', 'Finance', 'sens'], ['stats', 'Statistics', 'sens'], ['marketing', 'Marketing', 'sens'], ['delivery', 'Delivery', 'del'], ['procurement', 'Procurement', 'proc'], ['quality', 'Data quality', 'all']];
  const ROLEMAP = { full: ['all', 'sales', 'inv', 'sens', 'del', 'proc'], view: ['all', 'sales', 'inv', 'sens', 'del', 'proc'], acct: ['all', 'sales', 'inv', 'sens', 'del', 'proc'], shop: ['sales', 'del'], stock: ['inv', 'del'], proc: ['proc', 'inv'] };
  const can = k => (ROLEMAP[ROLE] || []).includes(k);
  const tabsFor = () => TABS.filter(t => can(t[2]));
  const money = n => n == null ? '–' : f(Math.round(n));
  const pctS = (n, d = 1) => n == null ? '–' : n.toFixed(d) + '%';
  const num = (n, d = 1) => n == null ? '–' : (Math.abs(n - Math.round(n)) < 1e-9 ? Math.round(n).toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: d }));
  const cost = n => (typeof avgOf === 'function' ? avgOf(n) : 0) || 0;
  const colOf = i => PAL[i % PAL.length];

  /* ---------- period and filters ---------- */
  function range() {
    const T = TD(); let from, to = T;
    const okD = x => /^\d{4}-\d{2}-\d{2}$/.test(x || '') && !isNaN(new Date(x + 'T00:00:00Z'));
    if (V.pre === 'custom') { from = okD(V.from) ? V.from : dsh(T, -29); to = okD(V.to) ? V.to : T; if (to < from) { const t = from; from = to; to = t; } }
    else if (V.pre === 'month') from = T.slice(0, 8) + '01';
    else if (V.pre === 'year') from = T.slice(0, 4) + '-01-01';
    else from = dsh(T, -(+V.pre - 1));
    const n = ddf(to, from) + 1;
    return { from, to, n, pf: dsh(from, -n), pt: dsh(from, -1) };
  }
  function sales(from, to) { // sales lines after the channel and product filters
    return S.pos.filter(p => pOk(p) && p.date >= from && p.date <= to && (V.chan === 'all' || (V.chan === 'web') === !!p.web)).map(p => {
      let lines = p.lines || []; if (V.item) lines = lines.filter(l => l.item === V.item); if (!lines.length) return null;
      const rev = lines.reduce((a, l) => a + (+l.amt || (+l.qty * +l.price) || 0), 0), cg = lines.reduce((a, l) => a + cost(l.item) * (+l.qty || 0), 0), u = lines.reduce((a, l) => a + (+l.qty || 0), 0);
      return { p, date: p.date, rev, cogs: cg, gp: rev - cg, units: u, lines, web: !!p.web };
    }).filter(Boolean);
  }
  const tot = L => ({ rev: B.util.sum(L.map(x => x.rev)), cogs: B.util.sum(L.map(x => x.cogs)), gp: B.util.sum(L.map(x => x.gp)), units: B.util.sum(L.map(x => x.units)), n: L.length });
  const keyOf = d => V.grain === 'month' ? d.slice(0, 7) : V.grain === 'week' ? dsh(d, -((new Date(d + 'T00:00:00Z').getUTCDay() + 6) % 7)) : d;
  function series(L, from, to, pick) {
    const m = new Map(); for (let d = from, i = 0; d <= to && i < 4000; d = dsh(d, 1), i++) m.set(keyOf(d), 0);
    L.forEach(x => { const k = keyOf(x.date); m.set(k, (m.get(k) || 0) + pick(x)); }); const ks = [...m.keys()].sort(); return { labels: ks, values: ks.map(k => m.get(k)) };
  }
  const dailyRevenue = (from, to) => { const L = S.pos.filter(p => pOk(p) && p.date >= from && p.date <= to), m = {}; L.forEach(p => m[p.date] = (m[p.date] || 0) + pTot(p)); const out = []; for (let d = from; d <= to; d = dsh(d, 1)) out.push(m[d] || 0); return out; };

  /* ---------- charts (SVG, interactive) ---------- */
  function chart(id, cfg) {
    const type = V.ctype[id] || cfg.type || 'line', W = 640, H = cfg.h || 240, m = { l: 54, r: 12, t: 14, b: cfg.rot ? 62 : 34 }, iw = W - m.l - m.r, ih = H - m.t - m.b, labs = cfg.labels, ser = cfg.series;
    const all = ser.flatMap(s => s.values).filter(B.util.isNum); if (!labs.length || !all.length) return `<div class="mut">Nothing to chart for this selection.</div>`;
    let lo = Math.min(0, ...all), hi = Math.max(...all, 0); if (hi === lo) hi = lo + 1; const pad = (hi - lo) * .06; hi += pad; if (lo < 0) lo -= pad;
    const x = i => m.l + (labs.length === 1 ? iw / 2 : (type === 'bar' ? (i + .5) * iw / labs.length : i * iw / (labs.length - 1))), y = v => m.t + ih - (v - lo) / (hi - lo) * ih, fmt = cfg.fmt || (v => num(v, 0));
    let g = ''; for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, yy = y(v); g += `<line x1="${m.l}" x2="${W - m.r}" y1="${yy}" y2="${yy}" stroke="currentColor" stroke-opacity=".12"/><text x="${m.l - 6}" y="${yy + 4}" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".7">${esc(cfg.axisFmt ? cfg.axisFmt(v) : v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? Math.round(v / 1e3) + 'k' : Math.round(v))}</text>`; }
    const step = Math.max(1, Math.ceil(labs.length / (cfg.rot ? 12 : 7))); labs.forEach((l, i) => { if (i % step === 0) g += cfg.rot ? `<text transform="translate(${x(i)},${H - m.b + 12}) rotate(-35)" text-anchor="end" font-size="10" fill="currentColor" fill-opacity=".7">${esc(String(l).slice(0, 18))}</text>` : `<text x="${x(i)}" y="${H - 10}" text-anchor="middle" font-size="10" fill="currentColor" fill-opacity=".7">${esc(String(l).slice(cfg.cut == null ? 5 : cfg.cut))}</text>`; });
    if (lo < 0) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(0)}" y2="${y(0)}" stroke="currentColor" stroke-opacity=".45"/>`;
    ser.forEach((s, si) => { const c = s.color || colOf(si);
      if (type === 'bar') { const bw = iw / labs.length / ser.length * .72; s.values.forEach((v, i) => { if (!B.util.isNum(v)) return; const x0 = x(i) - bw * ser.length / 2 + si * bw, y0 = Math.min(y(v), y(0)), hh = Math.abs(y(v) - y(0)); g += `<rect x="${x0}" y="${y0}" width="${bw}" height="${Math.max(hh, 1)}" fill="${c}" data-t="${esc(labs[i] + ' · ' + (s.name || '') + ': ' + (s.fmt || fmt)(v))}" data-c="${id}|${i}" class="bip"/>`; }); }
      else { const pts = s.values.map((v, i) => B.util.isNum(v) ? [x(i), y(v), i, v] : null).filter(Boolean); g += `<polyline fill="none" stroke="${c}" stroke-width="2" stroke-linejoin="round" points="${pts.map(p => p[0] + ',' + p[1]).join(' ')}" ${s.dash ? 'stroke-dasharray="5 4"' : ''}/>`; if (s.band) g += `<polygon fill="${c}" fill-opacity=".12" points="${s.band.map((b, i) => x(i) + ',' + y(b[1])).join(' ')} ${s.band.map((b, i) => [x(s.band.length - 1 - i), y(s.band[s.band.length - 1 - i][0])]).map(q => q.join(',')).join(' ')}"/>`; pts.forEach(p => { g += `<circle cx="${p[0]}" cy="${p[1]}" r="${labs.length > 60 ? 3 : 4}" fill="${c}" fill-opacity="${labs.length > 60 ? 0 : 1}" stroke="${labs.length > 60 ? 'none' : 'var(--card,#fff)'}" data-t="${esc(labs[p[2]] + ' · ' + (s.name || '') + ': ' + (s.fmt || fmt)(p[3]))}" data-c="${id}|${p[2]}" class="bip"/>`; }); } });
    const leg = ser.length > 1 ? `<div class="mut" style="font-size:12px">${ser.map((s, i) => `<span style="margin-right:12px"><span style="display:inline-block;width:10px;height:10px;background:${s.color || colOf(i)};border-radius:2px"></span> ${esc(s.name || '')}</span>`).join('')}</div>` : '';
    BIC[id] = cfg;
    return `<div class="bichart" data-id="${id}">${cfg.title ? `<div class="row" style="border:0;padding:0 0 4px"><b>${esc(cfg.title)}</b><span class="noprint">${cfg.types === false ? '' : `<button class="x" onclick="biType('${id}')">${type === 'bar' ? 'Line' : 'Bars'}</button> `}<button class="x" onclick="biPng('${id}')">PNG</button> <button class="x" onclick="biCsv('${id}')">CSV</button></span></div>` : ''}<svg id="svg_${id}" viewBox="0 0 ${W} ${H}" width="100%" style="max-width:100%;color:var(--ink,#222);touch-action:pan-y" role="img" aria-label="${esc(cfg.title || 'chart')}">${g}</svg>${leg}<div class="mut" id="det_${id}" style="min-height:18px;font-size:12px">${cfg.hint || 'Tap or hover a point for exact values.'}</div></div>`;
  }
  const BIC = {};

  /* ---------- small UI pieces ---------- */
  const note = t => `<div class="mut" style="font-size:12px;margin:4px 0">${t}</div>`;
  const warn = t => `<div class="warn">${t}</div>`;
  const delta = (cur, prv, inv) => { if (cur == null || prv == null) return { t: 'no earlier figure to compare', c: 'mut' }; const d = cur - prv, p = prv ? d / Math.abs(prv) * 100 : null, up = d > 0, good = inv ? !up : up; return { t: (up ? '▲ ' : d < 0 ? '▼ ' : '– ') + (p == null ? '' : Math.abs(p).toFixed(1) + '% · ') + (up ? '+' : '−') + num(Math.abs(d), 0), c: d === 0 ? 'mut' : good ? 'pos' : 'neg' }; };
  const kpi = (label, cur, prv, fmt, inv, hint) => { const d = delta(cur, prv, inv); return `<div class="card" style="margin:0"><div class="mut" style="font-size:12px">${esc(label)}</div><div style="font-size:20px;font-weight:700">${fmt(cur)}</div><div class="${d.c}" style="font-size:12px">${d.t}</div><div class="mut" style="font-size:11px">Before: ${fmt(prv)}</div>${hint ? `<div class="mut" style="font-size:11px">${hint}</div>` : ''}</div>`; };
  const grid = h => `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:8px;margin:8px 0">${h}</div>`;
  const tbl = (head, rows, cls) => `<div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:13px"><tr>${head.map((h, i) => `<th align="${i ? 'right' : 'left'}">${esc(h)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map((c, i) => `<td class="${i ? 'num' : ''}">${c}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const explain = (title, formula, vars, text) => `<details class="card"><summary><b>${esc(title)}</b> <span class="mut">how it is worked out</span></summary><div style="font-family:monospace;margin:6px 0">${formula}</div><div class="mut">${vars}</div><div>${text}</div></details>`;

  /* ---------- remote data (new bi_* tables) ---------- */
  async function load(force) {
    if (V.loading || (!force && V.data && Date.now() - V.at < 60000)) return; V.loading = true; V.err = '';
    const d = { camps: [], stats: [], corders: [], deliv: [], snaps: [], ok: false };
    try {
      if (can('sens')) { const [a, b, c] = await Promise.all([sb.from('bi_campaigns').select('*').order('start_date', { ascending: false }).limit(500), sb.from('bi_campaign_stats').select('*').order('stat_date').limit(5000), sb.from('bi_campaign_orders').select('*').order('order_date').limit(5000)]); if (a.error) throw a.error; d.camps = a.data || []; d.stats = b.data || []; d.corders = c.data || []; }
      if (can('del')) { const r = await sb.from('bi_delivery_costs').select('*').order('recorded_at', { ascending: false }).limit(5000); if (r.error) throw r.error; d.deliv = r.data || []; }
      if (can('inv') || can('all')) { const r = await sb.from('bi_stock_snapshots').select('snap_date,item,qty,unit_cost').order('snap_date').limit(20000); if (!r.error) d.snaps = r.data || []; }
      d.ok = true;
    } catch (e) { V.err = String((e && e.message) || e); }
    V.data = d; V.at = Date.now(); V.loading = false; schedRender();
  }

  /* ---------- screens ---------- */
  function controls() {
    const r = range(), pre = [['7', '7 days'], ['30', '30 days'], ['90', '90 days'], ['month', 'This month'], ['year', 'This year'], ['custom', 'Custom']];
    const items = [...new Set(S.pos.flatMap(p => (p.lines || []).map(l => l.item)).filter(Boolean))].sort(), fresh = V.at ? Math.round((Date.now() - V.at) / 1000) : null;
    return `<div class="card noprint"><div class="seg" style="flex-wrap:wrap">${pre.map(p => `<button class="${V.pre === p[0] ? 'on' : ''}" onclick="biSet('pre','${p[0]}')">${p[1]}</button>`).join('')}</div>
    ${V.pre === 'custom' ? `<div class="seg"><input type="date" value="${V.from || r.from}" onchange="biSet('from',this.value)"><input type="date" value="${V.to || r.to}" onchange="biSet('to',this.value)"></div>` : ''}
    <div class="seg" style="flex-wrap:wrap;margin-top:6px"><select onchange="biSet('grain',this.value)">${[['day', 'Daily'], ['week', 'Weekly'], ['month', 'Monthly']].map(g => `<option value="${g[0]}" ${V.grain === g[0] ? 'selected' : ''}>${g[1]}</option>`).join('')}</select>
    <select onchange="biSet('chan',this.value)">${[['all', 'All channels'], ['shop', 'Shop only'], ['web', 'Website only']].map(g => `<option value="${g[0]}" ${V.chan === g[0] ? 'selected' : ''}>${g[1]}</option>`).join('')}</select>
    <select onchange="biSet('item',this.value)"><option value="">All products</option>${items.map(i => `<option ${V.item === i ? 'selected' : ''}>${esc(i)}</option>`).join('')}</select></div>
    <div class="mut" style="font-size:12px">${r.from} to ${r.to} (${r.n} days), compared with ${r.pf} to ${r.pt}. ${V.loading ? 'Loading…' : fresh != null ? 'Extra data updated ' + (fresh < 5 ? 'just now' : fresh + 's ago') + '.' : ''} <button class="x" onclick="biRefresh()">Refresh</button></div>
    ${can('sens') ? `<div class="seg" style="margin-top:6px;flex-wrap:wrap"><span class="mut" style="align-self:center">Combined report for this period:</span><button class="x" onclick="biCombined('pdf')">PDF</button><button class="x" onclick="biCombined('xlsx')">Excel</button></div>` : ''}
    ${V.err ? warn('Some analysis data could not be loaded. If you have not run bi-1-data-capture.sql yet, marketing, delivery and stock-history sections stay empty. ' + esc(V.err)) : ''}</div>`;
  }
  const costNote = note('Profit uses each product’s average purchase cost today (an estimate, not the cost recorded at the moment of each sale).');

  function overview() {
    const r = range(), cur = sales(r.from, r.to), prv = sales(r.pf, r.pt), a = tot(cur), b = tot(prv), filt = V.item || V.chan !== 'all';
    const dr = series(cur, r.from, r.to, x => x.rev), dg = series(cur, r.from, r.to, x => x.gp);
    const full = can('sens'), pl = full && !filt ? profit(r.from, r.to) : null, pl0 = full && !filt ? profit(r.pf, r.pt) : null;
    const invNow = full && !filt ? invVal(r.to) : null, invPrev = full && !filt ? invVal(r.pf === r.pt ? r.pf : r.pt) : null, invBeg = full && !filt ? invVal(dsh(r.from, -1)) : null;
    const itr = full && !filt ? B.biz.itr(a.cogs, B.biz.avgInventory(invBeg, invNow)) : null, itr0 = full && !filt ? B.biz.itr(b.cogs, B.biz.avgInventory(invVal(dsh(r.pf, -1)), invPrev)) : null;
    const P = S.pos.filter(pOk), m = full ? custMap(P) : null, rs = m ? repeatStats(m, r.from, r.to) : null, rs0 = m ? repeatStats(m, r.pf, r.pt) : null;
    const hist = dailyRevenue(dsh(r.to, -179), r.to), nz = hist.findIndex(v => v > 0), series0 = nz < 0 ? [] : hist.slice(nz), fc = B.ts.forecastSeries(series0, { h: 30, period: 7 });
    const fcSum = fc.forecast ? B.util.sum(fc.forecast.map(x => Math.max(0, x.value))) : null;
    let h = controls() + grid(
      kpi('Revenue', a.rev, b.rev, money) + kpi('Gross profit (est.)', a.gp, b.gp, money) + kpi('Gross margin', a.rev ? a.gp / a.rev * 100 : null, b.rev ? b.gp / b.rev * 100 : null, pctS) +
      kpi('Completed sales', a.n, b.n, v => num(v, 0)) + kpi('Average sale', B.biz.aov(a.rev, a.n), B.biz.aov(b.rev, b.n), money) + kpi('Units sold', a.units, b.units, v => num(v, 0)) +
      (pl ? kpi('Net profit', pl.np, pl0.np, money, false, 'from the income statement') : '') + (pl ? kpi('Inventory value', invNow, invPrev, money, false, 'at cost, end of period') : '') +
      (pl ? kpi('Inventory turnover', itr, itr0, v => v == null ? '–' : v.toFixed(2) + '×', false, 'COGS ÷ average stock') : '') + (rs ? kpi('Repeat customers', rs.repeatRate, rs0.repeatRate, pctS, false, rs.cur + ' identified buyers') : '') +
      kpi('Sales growth', b.rev ? (a.rev - b.rev) / b.rev * 100 : null, null, pctS, false, 'vs the period before')) + (filt ? note('Net profit, inventory and customer figures need the filters set to all products and all channels, so they are hidden while a filter is on.') : '') + costNote;
    h += `<div class="card">${chart('ov_rev', { title: 'Revenue and gross profit', labels: dr.labels, series: [{ name: 'Revenue', values: dr.values }, { name: 'Gross profit (est.)', values: dg.values }], hint: 'Tap a point for exact values.' })}</div>`;
    // forecast card
    h += `<div class="card"><b>Next 30 days: revenue forecast</b>`;
    if (!fc.forecast) h += note(esc(fc.notes.join(' ')) + ' It needs at least 8 days of sales history; it will start working by itself as sales are recorded.');
    else { const labs = [...Array.from({ length: Math.min(30, series0.length) }, (_, i) => dsh(r.to, -(Math.min(30, series0.length) - 1 - i))), ...fc.forecast.map((x, i) => dsh(r.to, i + 1))], hist2 = series0.slice(-Math.min(30, series0.length));
      h += `<div style="font-size:20px;font-weight:700">${money(fcSum)} <span class="mut" style="font-size:12px">projected, ${fc.reliable ? 'model fits recent days reasonably' : 'rough guide only'}</span></div>` + chart('ov_fc', { title: '', labels: labs, h: 200, types: false, series: [{ name: 'Actual', values: [...hist2, ...Array(30).fill(null)] }, { name: 'Forecast', dash: true, values: [...Array(hist2.length).fill(null), ...fc.forecast.map(x => Math.max(0, x.value))], color: '#c9a227' }] }) +
        note('Model: ' + esc(fc.best) + '. Tested on the last ' + fc.holdoutPoints + ' days held back: average miss ' + money(fc.accuracy && fc.accuracy.mae) + ' per day' + (fc.accuracy && fc.accuracy.mape != null ? ' (' + fc.accuracy.mape.toFixed(0) + '% of actual)' : '') + '. Generated ' + new Date().toLocaleString() + ' from ' + series0.length + ' days of real sales. ' + esc(fc.notes.join(' '))); }
    h += `</div>`;
    // products
    const it = {}; cur.forEach(x => x.lines.forEach(l => { const k = l.item || l.name, o = it[k] = it[k] || { name: l.name || k, units: 0, rev: 0, gp: 0 }, a2 = +l.amt || (+l.qty * +l.price) || 0; o.units += +l.qty || 0; o.rev += a2; o.gp += a2 - cost(l.item) * (+l.qty || 0); }));
    const arr = Object.values(it).sort((p, q) => q.rev - p.rev), top = arr.slice(0, 5), slow = arr.slice(-5).reverse();
    h += `<div class="card"><b>Best sellers</b>${top.length ? tbl(['Product', 'Units', 'Revenue', 'Profit'], top.map(o => [esc(o.name), num(o.units), money(o.rev), money(o.gp)])) : note('No sales in this period.')}</div>`;
    const stockMap = typeof posStockMap === 'function' ? posStockMap() : {}, sold = new Set(Object.keys(it)), slowStock = Object.keys(stockMap).filter(k => stockMap[k] > 0 && !sold.has(k)).slice(0, 8);
    h += `<div class="card"><b>Slow movers</b>${slowStock.length ? note('In stock but with no sales in this period: ' + slowStock.map(esc).join(', ')) : note('Every item in stock sold at least once in this period.')}${slow.length > 1 ? tbl(['Lowest sellers sold', 'Units', 'Revenue'], slow.map(o => [esc(o.name), num(o.units), money(o.rev)])) : ''}</div>`;
    h += findings(r, a, b, rs, rs0);
    return h;
  }
  function findings(r, a, b, rs, rs0) {
    const F = [], pc = (c, p) => p ? (c - p) / p * 100 : null, w = pc(a.rev, b.rev);
    if (a.n >= 5 && b.n >= 5 && w != null && Math.abs(w) >= 10) F.push(['Fact', 'Revenue is ' + Math.abs(w).toFixed(0) + '% ' + (w > 0 ? 'higher' : 'lower') + ' than the previous period (' + money(a.rev) + ' vs ' + money(b.rev) + ').', 'Sum of sales in each period; ' + a.n + ' and ' + b.n + ' sales.', w > 0 ? 'Find out which products or days drove it and whether it can be repeated.' : 'Check stock-outs, price changes and promotions in the earlier period.']);
    const m1 = a.rev ? a.gp / a.rev * 100 : null, m0 = b.rev ? b.gp / b.rev * 100 : null; if (m1 != null && m0 != null && Math.abs(m1 - m0) >= 3) F.push(['Fact', 'Gross margin moved from ' + m0.toFixed(1) + '% to ' + m1.toFixed(1) + '%.', '(Revenue − estimated cost) ÷ revenue, cost = average purchase price.', m1 < m0 ? 'Check recent purchase prices and discounting.' : 'Confirm the cost figures are right before relying on the improvement.']);
    if (rs && rs0 && rs.cur >= 10 && Math.abs(rs.repeatRate - rs0.repeatRate) >= 5) F.push(['Fact', 'Repeat customers are ' + rs.repeatRate.toFixed(0) + '% of identified buyers (was ' + rs0.repeatRate.toFixed(0) + '%).', 'Buyers with 2 or more purchases ÷ buyers in the period; ' + rs.cur + ' identified buyers.', 'Only customers recorded with an ID are counted.']);
    const dl = V.data && V.data.deliv.filter(x => x.recorded_at >= r.from), fl = dl ? dl.filter(x => x.outcome !== 'delivered').length : 0; if (dl && dl.length >= 8 && fl / dl.length >= .15) F.push(['Fact', fl + ' of ' + dl.length + ' recorded delivery attempts failed (' + (fl / dl.length * 100).toFixed(0) + '%).', 'Failed attempts ÷ all attempts in the period.', 'See the Delivery tab for reasons.']);
    return `<div class="card"><b>Findings</b> <span class="mut">(facts from your own data; no predictions here)</span>${F.length ? F.map(x => `<div style="margin:8px 0;padding:8px;border-left:3px solid var(--gold,#c9a227)"><span class="bd b-n">${x[0]}</span> ${esc(x[1])}<div class="mut" style="font-size:12px">Method: ${esc(x[2])} Compared with the period before. Generated ${new Date().toLocaleDateString()}.</div><div style="font-size:13px">Suggested action: ${esc(x[3])}</div></div>`).join('') : note('Nothing unusual to report for this period. Findings appear when a change is large enough, with enough sales behind it.')}</div>`;
  }

  function salesTab() {
    const r = range(), L = sales(r.from, r.to), a = tot(L); let h = controls();
    const byD = series(L, r.from, r.to, x => x.rev), byC = series(L.filter(x => x.web), r.from, r.to, x => x.rev), byS = series(L.filter(x => !x.web), r.from, r.to, x => x.rev);
    h += `<div class="card">${chart('s_trend', { title: 'Sales by ' + V.grain, labels: byD.labels, series: V.chan === 'all' ? [{ name: 'Shop', values: byS.values }, { name: 'Website', values: byC.values }] : [{ name: 'Revenue', values: byD.values }], type: 'bar' })}${note('Total ' + money(a.rev) + ' from ' + a.n + ' sales.')}</div>`;
    const dow = Array(7).fill(0), dn = Array(7).fill(0), hr = Array(24).fill(0), seen = Array.from({ length: 7 }, () => new Set()); L.forEach(x => { const d = (new Date(x.date + 'T00:00:00Z').getUTCDay() + 6) % 7; dow[d] += x.rev; seen[d].add(x.date); const t = x.p.time && /^(\d\d):/.exec(x.p.time); if (t) hr[+t[1]] += x.rev; });
    const wd = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    h += `<div class="card">${chart('s_dow', { title: 'Average takings by day of week', labels: wd, series: [{ name: 'Average per day', values: dow.map((v, i) => seen[i].size ? v / seen[i].size : null) }], type: 'bar', cut: 0, types: false })}${note('Each bar is total takings ÷ the number of those weekdays that had sales. Weekdays with no sales are left empty.')}</div>`;
    const hasT = hr.some(v => v > 0); h += `<div class="card">${hasT ? chart('s_hour', { title: 'Sales by hour of day', labels: hr.map((_, i) => String(i).padStart(2, '0') + 'h'), series: [{ name: 'Revenue', values: hr }], type: 'bar', cut: 0, types: false }) : note('Sale times are not recorded on these sales.')}</div>`;
    const pm = {}; L.forEach(x => { const k = x.p.web ? 'Website: ' + (x.p.pay || '') : (x.p.pay || (x.p.mm ? 'mobile' : 'cash')); pm[k] = (pm[k] || 0) + x.rev; }); const pe = Object.entries(pm).sort((p, q) => q[1] - p[1]);
    h += `<div class="card"><b>By payment method</b>${pe.length ? tbl(['Method', 'Revenue', 'Share'], pe.map(([k, v]) => [esc(k), money(v), pctS(a.rev ? v / a.rev * 100 : 0)])) : note('No sales.')}</div>`;
    const it = {}; L.forEach(x => x.lines.forEach(l => { const k = l.item || l.name, o = it[k] = it[k] || { name: l.name || k, u: 0, rev: 0, gp: 0 }, a2 = +l.amt || (+l.qty * +l.price) || 0; o.u += +l.qty || 0; o.rev += a2; o.gp += a2 - cost(l.item) * (+l.qty || 0); }));
    const ar = Object.values(it).sort((p, q) => q.rev - p.rev); h += `<div class="card"><b>By product</b>${chart('s_prod', { title: '', labels: ar.slice(0, 10).map(o => o.name), series: [{ name: 'Revenue', values: ar.slice(0, 10).map(o => o.rev) }, { name: 'Profit (est.)', values: ar.slice(0, 10).map(o => o.gp) }], type: 'bar', rot: true, h: 280, types: false })}${tbl(['Product', 'Units', 'Revenue', 'Profit', 'Margin'], ar.slice(0, 30).map(o => [esc(o.name), num(o.u), money(o.rev), money(o.gp), pctS(o.rev ? o.gp / o.rev * 100 : null, 0)]))}<button class="x" onclick="biCsvRows('sales_by_product',${esc(JSON.stringify(JSON.stringify([['Product', 'Units', 'Revenue', 'Profit_est'], ...ar.map(o => [o.name, o.u, o.rev, o.gp])])))})">Download CSV</button></div>`;
    return h + costNote;
  }

  function inventory() {
    const r = range(), mp = typeof posStockMap === 'function' ? posStockMap() : {}, items = Object.keys(mp).sort(), L = S.pos.filter(pOk), win = 28, from = dsh(r.to, -(win - 1));
    const dem = {}; L.filter(p => p.date >= from && p.date <= r.to).forEach(p => (p.lines || []).forEach(l => { if (l.item) dem[l.item] = (dem[l.item] || 0) + (+l.qty || 0); }));
    const rows = items.map(i => { const q = mp[i], dd = (dem[i] || 0) / win, lead = (typeof leadFor === 'function' ? leadFor(i).d : 7) || 7, val = Math.max(0, q) * cost(i); return { i, q, dd, lead, val, rop: dd * lead, days: dd > 0 ? q / dd : null }; });
    const abc = B.biz.abc(rows.filter(o => o.val > 0).map(o => ({ id: o.i, value: (dem[o.i] || 0) * cost(o.i) * (365 / win) })).filter(o => o.value > 0));
    let h = controls() + grid(`<div class="card" style="margin:0"><div class="mut" style="font-size:12px">Stock value (at cost)</div><div style="font-size:20px;font-weight:700">${money(B.util.sum(rows.map(o => o.val)))}</div><div class="mut" style="font-size:11px">${items.length} items tracked</div></div>` + `<div class="card" style="margin:0"><div class="mut" style="font-size:12px">At or below reorder level</div><div style="font-size:20px;font-weight:700">${rows.filter(o => o.dd > 0 && o.q <= o.rop).length}</div></div>` + `<div class="card" style="margin:0"><div class="mut" style="font-size:12px">Out of stock but selling</div><div style="font-size:20px;font-weight:700">${rows.filter(o => o.q <= 0 && o.dd > 0).length}</div></div>`);
    const alert = rows.filter(o => o.dd > 0 && o.q <= o.rop * 1.25).sort((p, q) => (p.days ?? 1e9) - (q.days ?? 1e9));
    h += `<div class="card"><b>Reorder alerts</b>${alert.length ? tbl(['Item', 'In stock', 'Sells / day', 'Days left', 'Lead time', 'Reorder at'], alert.slice(0, 40).map(o => [esc(o.i), num(o.q), num(o.dd, 1), o.days == null ? '–' : num(o.days, 0), o.lead + 'd', num(o.rop, 0)])) : note('No item is close to its reorder level.')}${note('Reorder level = average daily sales over the last ' + win + ' days × supplier lead time. Safety stock is not added here; the Procurement tab’s safety stock needs more history.')}</div>`;
    h += `<div class="card"><b>ABC classification</b> <span class="mut">by yearly value used</span>${abc.length ? tbl(['Item', 'Class', 'Value/yr', 'Cumulative'], abc.slice(0, 40).map(o => [esc(o.id), `<b>${o.class}</b>`, money(o.value), pctS(o.cumPct, 0)])) + note('A = the items making the first 80% of usage value, B = the next 15%, C = the rest. Based on the last ' + win + ' days, scaled to a year.') : note('No sales of tracked items in the last ' + win + ' days.')}</div>`;
    h += explain('Reorder point', 'ROP = average daily demand × lead time + safety stock', 'Demand comes from your real sales; lead time from supplier history (default 7 days).', 'When stock falls to ROP, order now so goods arrive before you run out.');
    const sn = V.data ? V.data.snaps : [], days = [...new Set(sn.map(x => x.snap_date))].sort();
    h += `<div class="card"><b>Stock history (daily snapshots)</b>`;
    if (!days.length) h += note('No snapshots yet. After you run bi-1-data-capture.sql, the app saves one snapshot a day automatically the first time a partner, accountant, storekeeper or shopkeeper opens it. History cannot be rebuilt for earlier days, so stockout trends start from the first snapshot.');
    else { const byDay = days.map(d => B.util.sum(sn.filter(x => x.snap_date === d).map(x => Math.max(0, +x.qty) * (+x.unit_cost || 0)))), missing = B.quality.missingDays(days, days[0], days[days.length - 1], dsh);
      h += chart('i_snap', { title: 'Stock value by day', labels: days, series: [{ name: 'Stock value at cost', values: byDay }] }) + note(days.length + ' daily snapshots from ' + days[0] + '. ' + (missing.length ? missing.length + ' day(s) missing (nobody opened the app): ' + missing.slice(0, 6).join(', ') + (missing.length > 6 ? '…' : '') : 'No gaps.'));
      const out = {}; sn.filter(x => +x.qty <= 0).forEach(x => out[x.item] = (out[x.item] || 0) + 1); const oe = Object.entries(out).sort((p, q) => q[1] - p[1]).slice(0, 10);
      h += `<b>Days at zero stock</b>${oe.length ? tbl(['Item', 'Days at zero', 'Of snapshot days'], oe.map(([k, v]) => [esc(k), v, days.length])) : note('No item was at zero on any snapshot day.')}` + note('Stockout rate = days at zero ÷ days observed (only for items that appear in snapshots).'); }
    return h + '</div>';
  }

  function customers() {
    const r = range(), P = S.pos.filter(pOk), m = custMap(P), rs = repeatStats(m, r.from, r.to), rs0 = repeatStats(m, r.pf, r.pt), cur = P.filter(p => p.date >= r.from && p.date <= r.to), idn = cur.filter(p => ckey(p)).length;
    let h = controls() + grid(kpi('Identified buyers', rs.cur, rs0.cur, v => num(v, 0)) + kpi('New buyers', rs.newc, rs0.newc, v => num(v, 0)) + kpi('Returning buyers', rs.returning, rs0.returning, v => num(v, 0)) + kpi('Repeat rate', rs.repeatRate, rs0.repeatRate, pctS));
    h += note('Only sales linked to a customer are counted: ' + idn + ' of ' + cur.length + ' sales in this period (' + (cur.length ? (idn / cur.length * 100).toFixed(0) : 0) + '%). Anonymous walk-in sales are left out of customer figures.');
    const spend = Object.values(m).map(L => B.util.sum(L.map(pTot))), d = B.describe(spend);
    h += `<div class="card"><b>Customer spending (all time)</b>${d.n >= 5 ? grid(`<div><div class="mut">Customers</div><b>${d.n}</b></div><div><div class="mut">Average</div><b>${money(d.mean)}</b></div><div><div class="mut">Median</div><b>${money(d.median)}</b></div><div><div class="mut">Spread (sample sd)</div><b>${money(d.sdSample)}</b></div>`) + histogram('c_hist', spend, 8) + note('Sample statistics from ' + d.n + ' identified customers. Average above median means a few big spenders pull the average up.') : note('Needs at least 5 identified customers.')}</div>`;
    const fr = Object.values(m).map(L => L.length), fb = [1, 2, 3, 4, 5].map(k => fr.filter(x => k < 5 ? x === k : x >= 5).length);
    h += `<div class="card">${fr.length ? chart('c_freq', { title: 'How many purchases customers made', labels: ['1', '2', '3', '4', '5+'], series: [{ name: 'Customers', values: fb }], type: 'bar', cut: 0, types: false }) : note('No identified customers yet.')}</div>`;
    const cu = Object.entries(m).map(([k, L]) => ({ id: k, last: L[L.length - 1].date, orders: L.length, spend: B.util.sum(L.map(pTot)) })), seg = cu.length >= 10 ? B.biz.rfm(cu, r.to, ddf) : [], sc = {}; seg.forEach(x => sc[x.segment] = (sc[x.segment] || 0) + 1);
    h += `<div class="card"><b>Customer segments (RFM)</b>${seg.length ? tbl(['Segment', 'Customers', 'Share'], Object.entries(sc).sort((p, q) => q[1] - p[1]).map(([k, v]) => [esc(k), v, pctS(v / seg.length * 100, 0)])) + note('Recency (days since last purchase), Frequency (purchases) and Monetary value (spend) are each scored 1–5 against your own customers. Segments are rules of thumb, not predictions.') : note('Needs at least 10 identified customers.')}</div>`;
    return h;
  }
  function histogram(id, vals, bins) {
    const a = vals.filter(B.util.isNum).sort((p, q) => p - q); if (a.length < 2) return ''; const lo = a[0], hi = a[a.length - 1], w = (hi - lo) / bins || 1, c = Array(bins).fill(0); a.forEach(v => c[Math.min(bins - 1, Math.floor((v - lo) / w))]++);
    return chart(id, { title: 'Distribution', labels: c.map((_, i) => (lo + i * w >= 1e6 ? (lo + i * w) / 1e6 + 'M' : Math.round((lo + i * w) / 1000) + 'k')), series: [{ name: 'Customers', values: c }], type: 'bar', cut: 0, types: false, hint: 'Each bar counts customers whose total spend falls in that band (start of band shown).' });
  }

  function finance() {
    const r = range(), p = profit(r.from, r.to), q = profit(r.pf, r.pt), rev = p.ti - p.sr, rev0 = q.ti - q.sr; let h = controls();
    h += grid(kpi('Revenue (net of returns)', rev, rev0, money) + kpi('Cost of goods sold', p.cogs, q.cogs, money, true) + kpi('Gross profit', p.gp, q.gp, money) + kpi('Gross margin', rev ? p.gp / rev * 100 : null, rev0 ? q.gp / rev0 * 100 : null, pctS) + kpi('Operating expenses', p.te, q.te, money, true) + kpi('Net profit', p.np, q.np, money) + kpi('Net margin', rev ? p.np / rev * 100 : null, rev0 ? q.np / rev0 * 100 : null, pctS) + kpi('Expense ratio', rev ? p.te / rev * 100 : null, rev0 ? q.te / rev0 * 100 : null, v => pctS(v), true));
    h += `<div class="card"><b>Where the money went</b>${tbl(['', 'Amount'], [['Revenue', money(p.ti)], ['− Returns', money(p.sr)], ['− Cost of goods', money(p.cogs)], ['= Gross profit', money(p.gp)], ['− Operating expenses', money(p.te)], ['− Losses and write-offs', money(p.lt)], ['= Net profit', money(p.np)]])}${note('Same figures as the Income statement in Reports, so the two always agree. Profit is not cash: stock bought but not yet sold, credit sales not yet collected and loan repayments change cash differently.')}</div>`;
    const ex = Object.entries(p.exp).sort((a, b) => b[1] - a[1]); h += `<div class="card"><b>Expenses by category</b>${ex.length ? tbl(['Category', 'Amount', 'Share'], ex.map(([k, v]) => [esc(k || 'Uncategorised'), money(v), pctS(p.te ? v / p.te * 100 : 0, 0)])) : note('No expenses recorded in this period.')}</div>`;
    const aa = tot(sales(r.from, r.to)), contrib = aa.units ? (aa.rev - aa.cogs) / aa.units : null, be = contrib > 0 ? B.biz.breakEven(p.te + p.lt, contrib) : null;
    h += `<div class="card"><b>Break-even</b>${be != null ? `<div style="font-size:18px;font-weight:700">${num(be, 0)} units in this period</div>` + note('Fixed costs (expenses + losses) ' + money(p.te + p.lt) + ' ÷ average contribution per unit ' + money(contrib) + '. You sold ' + num(aa.units, 0) + ' units. This treats all expenses as fixed, so it is a rough guide.') : note('Needs sales with known costs.')}</div>`;
    return h + explain('Margins', 'Gross margin = (Revenue − COGS) ÷ Revenue × 100<br>Net margin = Net profit ÷ Revenue × 100', 'COGS = opening stock + purchases − returns − closing stock (as in the Income statement).', 'Gross margin shows pricing and buying quality; net margin shows what is left after running costs.');
  }

  /* ---------- marketing ---------- */
  function inCampaign(c, from, to) { return c.start_date <= to && (!c.end_date || c.end_date >= from); }
  function marketing() {
    const d = V.data, r = range(); let h = controls(); if (!d) return h + note('Loading…');
    const camps = d.camps.filter(c => inCampaign(c, r.from, r.to)), byP = {};
    camps.forEach(c => { const o = byP[c.platform] = byP[c.platform] || { platform: c.platform, n: 0, paid: 0, spend: 0, imp: 0, reach: 0, clicks: 0, eng: 0, visits: 0, inq: 0, has: {}, orders: 0, rev: 0, gp: 0, gpN: 0, newc: 0 }; o.n++; if (c.kind === 'paid') o.paid++; o.spend += +c.spend || 0;
      d.stats.filter(s => s.campaign_id === c.id && s.stat_date >= r.from && s.stat_date <= r.to).forEach(s => ['impressions', 'reach', 'clicks', 'engagement', 'visits', 'inquiries'].forEach(k => { if (s[k] != null) { const kk = { impressions: 'imp', engagement: 'eng', inquiries: 'inq' }[k] || k; o[kk] += s[k]; o.has[kk] = true; } }));
      d.corders.filter(x => x.campaign_id === c.id && x.order_date >= r.from && x.order_date <= r.to).forEach(x => { o.orders++; o.rev += +x.revenue; if (x.gross_profit != null) { o.gp += +x.gross_profit; o.gpN++; } if (x.new_customer) o.newc++; }); });
    const P = Object.values(byP).sort((a, b) => b.rev - a.rev), dash = (has, v, fmt) => has ? fmt(v) : '<span class="mut">not recorded</span>';
    h += `<div class="seg noprint"><button class="on" onclick="biCampEdit()">New campaign</button><button onclick="biCreditManual()">Credit a sale to a campaign</button></div>`;
    h += `<div class="card"><b>Platform comparison</b> <span class="mut">${r.from} to ${r.to}</span>${P.length ? tbl(['Platform', 'Spend', 'Inquiries', 'Cost / inquiry', 'Orders', 'Revenue', 'Gross profit', 'ROAS', 'Cost / new customer', 'Conversion'], P.map(o => [esc(o.platform) + `<div class="mut" style="font-size:11px">${o.n} campaign${o.n > 1 ? 's' : ''}, ${o.paid} paid</div>`, money(o.spend), dash(o.has.inq, o.inq, v => num(v, 0)), dash(o.has.inq && o.spend > 0, B.biz.cpi(o.spend, o.inq), money), num(o.orders, 0), money(o.rev), o.gpN ? money(o.gp) : '<span class="mut">–</span>', o.spend > 0 ? dash(true, B.biz.roas(o.rev, o.spend), v => v == null ? '–' : v.toFixed(2) + '×') : '<span class="mut">organic</span>', o.newc && o.spend > 0 ? money(B.biz.cac(o.spend, o.newc)) : '<span class="mut">–</span>', dash(o.has.inq, B.biz.conversion(o.orders, o.inq), v => pctS(v))])) + note('Platforms do not all report the same figures, so empty cells mean “not recorded”, never zero. Conversion here = credited orders ÷ inquiries recorded. ROAS = credited revenue ÷ spend: it counts revenue from orders credited to the campaign, which is not the same as extra revenue the campaign caused, and revenue is not profit. Judge platforms on gross profit and cost per new customer as well.') : note('No campaigns overlap this period. Add one with “New campaign”.')}</div>`;
    const sp = P.filter(o => o.spend > 0 || o.rev > 0); if (sp.length) h += `<div class="card">${chart('m_plat', { title: 'Spend vs revenue vs gross profit by platform', labels: sp.map(o => o.platform), type: 'bar', rot: true, types: false, series: [{ name: 'Spend', values: sp.map(o => o.spend) }, { name: 'Revenue credited', values: sp.map(o => o.rev) }, { name: 'Gross profit', values: sp.map(o => o.gpN ? o.gp : null) }] })}${note('This answers “which platform produces actual sales rather than just engagement”: compare the revenue and gross profit bars with the spend bar.')}</div>`;
    const eng = P.filter(o => o.has.eng || o.has.clicks); if (eng.length) h += `<div class="card">${tbl(['Platform', 'Impressions', 'Reach', 'Clicks', 'CTR', 'Engagement', 'Visits'], eng.map(o => [esc(o.platform), dash(o.has.imp, o.imp, v => num(v, 0)), dash(o.has.reach, o.reach, v => num(v, 0)), dash(o.has.clicks, o.clicks, v => num(v, 0)), dash(o.has.imp && o.has.clicks, B.biz.ctr(o.clicks, o.imp), pctS), dash(o.has.eng, o.eng, v => num(v, 0)), dash(o.has.visits, o.visits, v => num(v, 0))]))}</div>`;
    h += `<h2>Campaigns</h2>` + (d.camps.length ? d.camps.map(c => { const st = d.stats.filter(s => s.campaign_id === c.id), od = d.corders.filter(x => x.campaign_id === c.id), rv = B.util.sum(od.map(x => +x.revenue)); return `<div class="card"><div class="row" style="border:0;padding:0"><b>${esc(c.name)}</b><span class="mut">${esc(c.platform)} · ${c.kind}</span></div><div class="mut">${c.start_date}${c.end_date ? ' to ' + c.end_date : ' (ongoing)'} · spend ${money(+c.spend)}${c.offer ? ' · offer: ' + esc(c.offer) : ''}${c.discount_pct ? ' (' + c.discount_pct + '% off)' : ''}</div>${c.products ? `<div class="mut">Products: ${esc(c.products)}</div>` : ''}<div class="mut">${st.length} stat entr${st.length === 1 ? 'y' : 'ies'} · ${od.length} credited order${od.length === 1 ? '' : 's'} · ${money(rv)} revenue</div><div class="seg noprint"><button onclick="biStatAdd('${c.id}')">Add statistics</button><button onclick="biCampEdit('${c.id}')">Edit</button>${ROLE === 'full' ? `<button onclick="biCampDel('${c.id}')">Delete</button>` : ''}</div></div>`; }).join('') : `<div class="card mut">No campaigns yet.</div>`);
    return h;
  }

  /* ---------- delivery ---------- */
  function delivery() {
    const d = V.data, r = range(); let h = controls(); if (!d) return h + note('Loading…');
    const L = d.deliv.filter(x => x.recorded_at.slice(0, 10) >= r.from && x.recorded_at.slice(0, 10) <= r.to), ok = L.filter(x => x.outcome === 'delivered'), fail = L.filter(x => x.outcome !== 'delivered'), money2 = x => money(B.util.sum(x));
    if (!L.length) return h + `<div class="card">${note('No delivery attempts recorded in this period. Open a web order and tap “Record delivery” after each delivery attempt (cost, rider, outcome). That is what powers this page; nothing is estimated.')}</div>`;
    const fee = B.util.sum(ok.map(x => +x.fee_charged)), cst = B.util.sum(L.map(x => +x.actual_cost));
    h += grid(`<div class="card" style="margin:0"><div class="mut" style="font-size:12px">Attempts</div><b style="font-size:20px">${L.length}</b></div><div class="card" style="margin:0"><div class="mut" style="font-size:12px">Success rate</div><b style="font-size:20px">${pctS(B.biz.deliverySuccess(ok.length, L.length), 0)}</b></div><div class="card" style="margin:0"><div class="mut" style="font-size:12px">Delivery fees charged</div><b style="font-size:20px">${money(fee)}</b></div><div class="card" style="margin:0"><div class="mut" style="font-size:12px">Delivery cost</div><b style="font-size:20px">${money(cst)}</b></div><div class="card" style="margin:0"><div class="mut" style="font-size:12px">Delivery profit</div><b style="font-size:20px" class="${fee - cst >= 0 ? 'pos' : 'neg'}">${money(fee - cst)}</b></div><div class="card" style="margin:0"><div class="mut" style="font-size:12px">Cost per delivered order</div><b style="font-size:20px">${money(B.biz.costPerOrder(cst, ok.length))}</b></div>`);
    h += note('Delivery profit = fees charged on delivered orders − the actual cost of every attempt (failed attempts cost money too). It does not include the value of the goods.');
    const grp = (key, label) => { const m = {}; L.forEach(x => { const k = x[key] || 'Not recorded'; (m[k] = m[k] || []).push(x); }); return `<div class="card"><b>By ${label}</b>${tbl([label[0].toUpperCase() + label.slice(1), 'Attempts', 'Success', 'Avg cost', 'Fees', 'Profit', 'Avg minutes'], Object.entries(m).sort((a, b) => b[1].length - a[1].length).map(([k, v]) => { const o = v.filter(x => x.outcome === 'delivered'), f2 = B.util.sum(o.map(x => +x.fee_charged)), c2 = B.util.sum(v.map(x => +x.actual_cost)), dm = B.desc.mean(o.map(x => x.duration_min).filter(x => x != null)); return [esc(k), v.length, pctS(o.length / v.length * 100, 0), money(c2 / v.length), money(f2), `<span class="${f2 - c2 >= 0 ? 'pos' : 'neg'}">${money(f2 - c2)}</span>`, dm == null ? '–' : num(dm, 0)]; }))}</div>`; };
    const AR = { own_rider: 'Own rider', boda: 'Boda', courier: 'Courier', pickup: 'Customer pickup', other: 'Other' };
    h += (() => { const m = {}; L.forEach(x => { const k = AR[x.arrangement] || x.arrangement; (m[k] = m[k] || []).push(x); }); return `<div class="card"><b>By delivery arrangement</b>${tbl(['Arrangement', 'Attempts', 'Success', 'Avg cost', 'Fees', 'Profit', 'Avg minutes'], Object.entries(m).sort((a, b) => b[1].length - a[1].length).map(([k, v]) => { const o = v.filter(x => x.outcome === 'delivered'), f2 = B.util.sum(o.map(x => +x.fee_charged)), c2 = B.util.sum(v.map(x => +x.actual_cost)), dm = B.desc.mean(o.map(x => x.duration_min).filter(x => x != null)); return [esc(k), v.length, pctS(o.length / v.length * 100, 0), money(c2 / v.length), money(f2), `<span class="${f2 - c2 >= 0 ? 'pos' : 'neg'}">${money(f2 - c2)}</span>`, dm == null ? '–' : num(dm, 0)]; }))}${note('Minutes = time from release to the moment the attempt was recorded, so record it when the rider reports back.')}</div>`; })();
    h += grp('rider', 'rider');
    const rs = {}; fail.forEach(x => { const k = (x.fail_reason || 'No reason').trim(); rs[k] = (rs[k] || 0) + 1; }); const re = Object.entries(rs).sort((a, b) => b[1] - a[1]);
    h += `<div class="card"><b>Failed delivery reasons</b>${re.length ? tbl(['Reason', 'Count'], re.map(([k, v]) => [esc(k), v])) : note('No failed attempts. ')}</div>`;
    h += note('Sample sizes: ' + L.length + ' attempts. Compare arrangements only when each has a reasonable number of deliveries.');
    return h;
  }

  /* ---------- procurement ---------- */
  function procurementTab() {
    let h = controls(); const pts = pricePoints({ tx: S.tx, preq: S.preq, sprice: S.sprice }).filter(o => o.src === 'purchase'), by = {};
    pts.forEach(o => { (by[nk(o.item)] = by[nk(o.item)] || { item: o.item, p: [], s: {} }); by[nk(o.item)].p.push(o.price); (by[nk(o.item)].s[o.sup] = by[nk(o.item)].s[o.sup] || []).push(o.price); });
    const rows = Object.values(by).filter(o => o.p.length >= 3).map(o => { const d = B.describe(o.p); return { o, d }; }).sort((a, b) => (b.d.cv || 0) - (a.d.cv || 0));
    h += `<div class="card"><b>Purchase price variability</b>${rows.length ? tbl(['Item', 'Purchases', 'Average', 'Lowest', 'Highest', 'Variation (CV)'], rows.slice(0, 30).map(({ o, d }) => [esc(o.item), d.n, money(d.mean), money(d.min), money(d.max), pctS(d.cv, 1)])) + note('CV = standard deviation ÷ average × 100 (sample). A high CV means the price you pay swings a lot, so compare suppliers before buying. Only items bought 3 or more times are shown.') : note('Needs items purchased at least 3 times.')}</div>`;
    const sup = {}; pts.forEach(o => { const s = sup[o.sup] = sup[o.sup] || { n: 0, items: new Set() }; s.n++; s.items.add(nk(o.item)); });
    h += `<div class="card"><b>Suppliers used</b>${Object.keys(sup).length ? tbl(['Supplier', 'Purchases', 'Items'], Object.entries(sup).sort((a, b) => b[1].n - a[1].n).slice(0, 20).map(([k, v]) => [esc(k), v.n, v.items.size])) : note('No purchases recorded.')}</div>`;
    const lt = []; (S.preq || []).forEach(p => { const placed = (S.plog || []).filter(x => x.preq === p.id && x.stage === 'Order placed').map(x => x.date).sort()[0], g = (S.grn || []).filter(x => x.preq === p.id).map(x => x.date).sort()[0]; if (placed && g) lt.push({ s: p.supplier || 'Unknown', d: ddf(g, placed) }); });
    const ls = {}; lt.forEach(x => (ls[x.s] = ls[x.s] || []).push(x.d)); h += `<div class="card"><b>Supplier lead times</b>${lt.length ? tbl(['Supplier', 'Orders', 'Average days', 'Slowest'], Object.entries(ls).map(([k, v]) => [esc(k), v.length, num(B.desc.mean(v), 1), Math.max(...v)])) + note('Days from “Order placed” to the goods received note, for orders that went through the purchase-request workflow.') : note('Lead times need purchase requests with an “Order placed” update and a goods received note.')}</div>`;
    return h;
  }

  function quality() {
    const P = S.pos, dates = P.filter(pOk).map(p => p.date).sort(), first = dates[0], last = dates[dates.length - 1]; let h = controls();
    const miss = first ? B.quality.missingDays([...new Set(dates)], first, last, dsh) : [], dup = B.quality.duplicates(P.map(p => p.no)), voids = P.filter(p => !pOk(p)).length, fut = P.filter(p => p.date > TD()).length, zero = P.filter(p => pOk(p) && !(pTot(p) > 0)).length;
    const items = [...new Set(P.flatMap(p => (p.lines || []).map(l => l.item)).filter(Boolean))], nocost = items.filter(i => !cost(i));
    const rows = [['Sales on record', P.length, 'ok'], ['Sales history', first ? first + ' to ' + last + ' (' + (ddf(last, first) + 1) + ' days)' : 'none', first ? 'ok' : 'bad'], ['Days with no sales inside that span', miss.length + (miss.length ? ' (could be closed days or missing records)' : ''), miss.length > 10 ? 'warn' : 'ok'], ['Duplicate receipt numbers', dup.length ? dup.slice(0, 5).join(', ') : 'none', dup.length ? 'bad' : 'ok'], ['Voided sales (excluded)', voids, 'ok'], ['Sales dated in the future', fut, fut ? 'bad' : 'ok'], ['Sales with zero or negative total', zero, zero ? 'warn' : 'ok'], ['Sold items with no purchase cost on record (profit shown as 100% for them)', nocost.length ? nocost.slice(0, 8).join(', ') + (nocost.length > 8 ? '…' : '') : 'none', nocost.length ? 'warn' : 'ok'], ['Stock snapshots', V.data ? [...new Set(V.data.snaps.map(x => x.snap_date))].length + ' days' : '…', 'ok'], ['Marketing campaigns recorded', V.data ? V.data.camps.length : '…', 'ok'], ['Delivery attempts recorded', V.data ? V.data.deliv.length : '…', 'ok']];
    h += `<div class="card"><b>Data quality check</b>${tbl(['Check', 'Result'], rows.map(r => [esc(r[0]), `<span class="${r[2] === 'bad' ? 'neg' : r[2] === 'warn' ? 'neg' : ''}">${esc(String(r[1]))}</span>`]))}</div>`;
    const a = B.desc.sum(P.filter(pOk).map(p => 1)); h += note('Rules this page follows: no invented history (empty means empty), estimates are labelled, zero denominators show “–”, every statistic shows how many observations it uses, forecasts refuse to run on too little data, and a correlation never claims a cause.');
    return h;
  }

  function statsTab() {
    if (!window.BISTATS) { if (!V.sLoad) { V.sLoad = lib('bi-stats.js?v=1').then(() => schedRender()).catch(e => { V.sLoad = null; V.err = 'Could not load bi-stats.js: ' + e.message; schedRender(); }); } return controls() + '<p class="mut">Loading the statistics tools…</p>'; }
    return window.BISTATS.page();
  }
  /* ---------- page ---------- */
  function page() {
    const tabs = tabsFor(); if (!tabs.length) return '<p class="mut">Analysis is not available for your role.</p>'; if (!tabs.some(t => t[0] === V.tab)) V.tab = ({ proc: 'procurement', shop: 'sales', stock: 'inventory' })[ROLE] || tabs[0][0];
    if (!V.data && !V.loading) load();
    const body = ({ overview, sales: salesTab, inventory, customers, finance, stats: statsTab, marketing, delivery, procurement: procurementTab, quality })[V.tab]();
    return `<h1>Analysis</h1><div class="seg noprint" style="flex-wrap:wrap">${tabs.map(t => `<button class="${V.tab === t[0] ? 'on' : ''}" onclick="biTab('${t[0]}')">${t[1]}</button>`).join('')}</div>${body}`;
  }

  /* ---------- actions ---------- */
  const g = window;
  g.biTab = t => { V.tab = t; show(); };
  g.biSet = (k, v) => { V[k] = v; if (k === 'pre' && v !== 'custom') { V.from = V.to = ''; } show(); };
  g.biRefresh = () => load(true);
  g.biCombined = async kind => {
    if (!can('sens')) return toast('The combined report is for partners and the accountant.');
    try {
      toast('Building the report…'); if (!window.COMB) await lib('combined-report.js?v=1');
      const r = range(), sec = await COMB.build(r.from, r.to), meta = { from: r.from, to: r.to, generated: TD() + ' ' + new Date().toTimeString().slice(0, 5), by: (() => { try { return nameOf(ME) || ME; } catch (x) { return ME || ''; } })() };
      if (kind === 'xlsx') dl('dk_combined_report_' + r.to + '.xlsx', COMB.xlsx(sec, meta)); else dl('dk_combined_report_' + r.to + '.pdf', COMB.pdf(sec, meta));
      toast('Report ready.');
    } catch (e) { toast('Could not build the report: ' + (e && e.message || e)); }
  };
  g.biType = id => { V.ctype[id] = (V.ctype[id] || BIC[id].type || 'line') === 'bar' ? 'line' : 'bar'; show(); };
  const dl = (name, blob) => { const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500); };
  const csvEsc = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  g.biCsvRows = (name, json) => dl('dk_' + name + '_' + TD() + '.csv', new Blob([JSON.parse(json).map(r => r.map(csvEsc).join(',')).join('\n')], { type: 'text/csv' }));
  g.biCsv = id => { const c = BIC[id]; if (!c) return; g.biCsvRows(id, JSON.stringify([['Label', ...c.series.map(s => s.name || 'Value')], ...c.labels.map((l, i) => [l, ...c.series.map(s => s.values[i])])])); };
  g.biPng = id => { const svg = document.getElementById('svg_' + id); if (!svg) return; const s = new XMLSerializer().serializeToString(svg).replace(/currentColor/g, '#222').replace(/var\(--card,#fff\)/g, '#fff').replace('<svg ', '<svg xmlns="http://www.w3.org/2000/svg" '), img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = 1280; c.height = img.height / img.width * 1280 || 480; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0, c.width, c.height); c.toBlob(b => dl('dk_chart_' + id + '.png', b)); }; img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s); };
  // tooltip + click details (delegated, installed once)
  if (!window.__biTip) { window.__biTip = 1; const tip = document.createElement('div'); tip.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;background:#222;color:#fff;font-size:12px;padding:5px 8px;border-radius:6px;display:none;max-width:260px'; document.body.appendChild(tip);
    const mv = e => { const t = e.target && e.target.getAttribute && e.target.getAttribute('data-t'); if (!t) { tip.style.display = 'none'; return; } tip.textContent = t; tip.style.display = 'block'; const p = e.touches ? e.touches[0] : e; tip.style.left = Math.min(window.innerWidth - 270, p.clientX + 12) + 'px'; tip.style.top = Math.max(4, p.clientY - 34) + 'px'; };
    document.addEventListener('mouseover', mv); document.addEventListener('mousemove', mv); document.addEventListener('mouseout', () => tip.style.display = 'none'); document.addEventListener('touchstart', mv, { passive: true });
    document.addEventListener('click', e => { const c = e.target && e.target.getAttribute && e.target.getAttribute('data-c'); if (!c) return; const [id, i] = c.split('|'), cfg = BIC[id], el = document.getElementById('det_' + id); if (cfg && el) el.innerHTML = '<b>' + esc(String(cfg.labels[+i])) + '</b>: ' + cfg.series.map(s => esc((s.name || 'Value') + ' ' + ((s.fmt || cfg.fmt || (v => num(v, 0)))(s.values[+i] == null ? NaN : s.values[+i])).replace('NaN', '–'))).join(' · '); }); }

  async function rpcOrThrow(p) { const { data, error } = await p; if (error) throw error; return data; }
  const camp = id => V.data.camps.find(c => c.id === id);
  g.biCampEdit = async id => {
    const c = id ? camp(id) : { platform: '', name: '', kind: 'paid', start_date: TD(), end_date: '', spend: '', products: '', offer: '', discount_pct: '', notes: '' };
    const plat = ['Facebook', 'Instagram', 'WhatsApp status', 'WhatsApp broadcast', 'Google', 'YouTube', 'X (Twitter)', 'Radio', 'Flyers / posters', 'Events', 'Word of mouth', 'Other'];
    const v = await askForm(id ? 'Edit campaign' : 'New campaign', [{ k: 'platform', l: 'Platform (pick or type your own)', type: 'text', v: c.platform }, { k: 'name', l: 'Campaign name', type: 'text', v: c.name }, { k: 'kind', l: 'Paid or organic', opts: [['paid', 'Paid advertising'], ['organic', 'Organic (free) promotion']], sel: c.kind }, { k: 'start', l: 'Start date', type: 'date', v: c.start_date }, { k: 'end', l: 'End date (blank if ongoing)', type: 'date', v: c.end_date || '' }, { k: 'spend', l: 'Total advertising spend (UGX, 0 for organic)', type: 'number', v: String(c.spend ?? '') }, { k: 'products', l: 'Products promoted', type: 'text', v: c.products || '' }, { k: 'offer', l: 'Promotional offer or discount (words)', type: 'text', v: c.offer || '' }, { k: 'disc', l: 'Discount % (blank if none)', type: 'number', v: String(c.discount_pct ?? '') }]); if (!v) return;
    if (!v.platform.trim() || !v.name.trim()) return toast('Enter the platform and the campaign name.'); if (!v.start) return toast('Enter the start date.'); if (v.end && v.end < v.start) return toast('The end date is before the start date.');
    if (/tiktok/i.test(v.platform) && !(await askYes('You said TikTok is excluded for now. Record it anyway?'))) return;
    const row = { platform: v.platform.trim(), name: v.name.trim(), kind: v.kind, start_date: v.start, end_date: v.end || null, spend: +v.spend || 0, products: v.products.trim() || null, offer: v.offer.trim() || null, discount_pct: v.disc === '' ? null : +v.disc }; if (v.kind === 'organic' && row.spend > 0 && !(await askYes('Organic campaigns normally cost nothing. Keep the spend of ' + f(row.spend) + '?'))) return;
    try { if (id) await rpcOrThrow(sb.from('bi_campaigns').update(row).eq('id', id)); else await rpcOrThrow(sb.from('bi_campaigns').insert({ ...row, created_by: ME })); toast('Saved.'); await load(true); } catch (e) { toast(String(e.message || e)); }
  };
  g.biCampDel = async id => { if (!(await askYes('Delete this campaign with its statistics and credited orders? This cannot be undone.'))) return; try { await rpcOrThrow(sb.from('bi_campaigns').delete().eq('id', id)); await load(true); } catch (e) { toast(String(e.message || e)); } };
  g.biStatAdd = async id => {
    const v = await askForm('Campaign statistics for ' + camp(id).name, [{ k: 'd', l: 'Date (or the last day of the period these numbers cover)', type: 'date', v: TD() }, { k: 'impressions', l: 'Impressions (blank if the platform does not report it)', type: 'number', v: '' }, { k: 'reach', l: 'Reach (people reached)', type: 'number', v: '' }, { k: 'clicks', l: 'Clicks', type: 'number', v: '' }, { k: 'engagement', l: 'Engagement (likes, comments, shares, replies)', type: 'number', v: '' }, { k: 'visits', l: 'Website visits', type: 'number', v: '' }, { k: 'inquiries', l: 'Customer inquiries (calls, messages)', type: 'number', v: '' }, { k: 'note', l: 'Note', type: 'text', v: '' }]); if (!v) return;
    const row = { campaign_id: id, stat_date: v.d, note: v.note.trim() || null, created_by: ME }; let any = false; ['impressions', 'reach', 'clicks', 'engagement', 'visits', 'inquiries'].forEach(k => { if (v[k] !== '') { const n = Math.round(+v[k]); if (!(n >= 0)) { row._bad = 1; } row[k] = n; any = true; } });
    if (row._bad) return toast('Numbers cannot be negative.'); if (!any) return toast('Enter at least one number.'); if (row.clicks != null && row.impressions != null && row.clicks > row.impressions) return toast('Clicks cannot be more than impressions.'); if (row.reach != null && row.impressions != null && row.reach > row.impressions) return toast('Reach cannot be more than impressions.');
    try { await rpcOrThrow(sb.from('bi_campaign_stats').insert(row)); toast('Saved. Each entry counts once: enter new numbers for new days, not running totals.'); await load(true); } catch (e) { toast(String(e.message || e)); }
  };
  async function pickCampaign() {
    let L = []; try { L = await rpcOrThrow(sb.rpc('bi_campaign_names')); } catch (e) { toast('Run bi-1-data-capture.sql first.'); return null; } if (!L.length) { toast('No campaigns yet. A partner or the accountant must create one in Analysis > Marketing.'); return null; }
    const v = await askForm('Credit to which campaign?', [{ k: 'c', l: 'Campaign', opts: L.map(c => [c.id, c.platform + ' · ' + c.name + ' (' + c.start_date + ')']) }]); return v ? v.c : null;
  }
  async function addCredit(row) { try { await rpcOrThrow(sb.from('bi_campaign_orders').insert({ ...row, created_by: ME })); toast('Credited to the campaign.'); V.data = null; return true; } catch (e) { toast(/duplicate/i.test(String(e.message)) ? 'That order is already credited to a campaign.' : String(e.message || e)); return false; } }
  g.biCredit = async woId => { const o = WO.find(x => x.id == woId); if (!o) return; const c = await pickCampaign(); if (!c) return; const m = typeof woMargin === 'function' ? woMargin(o) : null, nw = !WO.some(x => x.id !== o.id && x.phone === o.phone && x.created_at < o.created_at && x.status !== 'cancelled'); await addCredit({ campaign_id: c, order_date: String(o.created_at).slice(0, 10), source: 'web', ref: o.no, revenue: +o.total, gross_profit: m && m.cost > 0 ? Math.round(m.profit) : null, gp_basis: m && m.cost > 0 ? 'estimated from purchase prices' : null, new_customer: nw }); };
  g.biCreditManual = async () => {
    const c = await pickCampaign(); if (!c) return; const v = await askForm('Credit a sale', [{ k: 'src', l: 'Which sale', opts: [['pos', 'Shop sale (receipt number)'], ['manual', 'Other / manual amount']] }, { k: 'ref', l: 'Receipt number (shop sale) or a short reference', type: 'text', v: '' }, { k: 'rev', l: 'Amount (only for manual; ignored for a shop receipt)', type: 'number', v: '' }, { k: 'nc', l: 'Was this a new customer?', opts: [['0', 'No / not sure'], ['1', 'Yes, new customer']] }, { k: 'date', l: 'Date (manual only)', type: 'date', v: TD() }]); if (!v) return;
    if (v.src === 'pos') { const p = S.pos.find(x => String(x.no).toLowerCase() === v.ref.trim().toLowerCase() && pOk(x)); if (!p) return toast('No shop sale with that receipt number.'); const rev = pTot(p), cg = (p.lines || []).reduce((a, l) => a + cost(l.item) * (+l.qty || 0), 0), known = (p.lines || []).every(l => cost(l.item) > 0); await addCredit({ campaign_id: c, order_date: p.date, source: 'pos', ref: String(p.no), revenue: rev, gross_profit: known ? Math.round(rev - cg) : null, gp_basis: known ? 'estimated from purchase prices' : null, new_customer: v.nc === '1' }); }
    else { if (!(+v.rev > 0)) return toast('Enter the amount.'); await addCredit({ campaign_id: c, order_date: v.date, source: 'manual', ref: v.ref.trim() || null, revenue: +v.rev, gross_profit: null, gp_basis: 'manual entry, profit not known', new_customer: v.nc === '1' }); }
  };
  g.biDelivery = async woId => {
    const o = WO.find(x => x.id == woId); if (!o) return;
    const riders = [...new Set((V.data ? V.data.deliv : []).map(x => x.rider).filter(Boolean))];
    const v = await askForm('Record delivery for ' + o.no, [{ k: 'outcome', l: 'Outcome', opts: [['delivered', 'Delivered'], ['failed', 'Failed attempt'], ['returned', 'Returned to shop']] }, { k: 'arr', l: 'How was it delivered', opts: [['own_rider', 'Own rider'], ['boda', 'Boda'], ['courier', 'Courier'], ['pickup', 'Customer pickup'], ['other', 'Other']] }, { k: 'rider', l: 'Rider or provider name' + (riders.length ? ' (used before: ' + riders.slice(0, 5).join(', ') + ')' : ''), type: 'text', v: '' }, { k: 'fee', l: 'Delivery fee charged to the customer (UGX, only counts if delivered)', type: 'number', v: '' }, { k: 'cost', l: 'What the delivery actually cost you (UGX)', type: 'number', v: '' }, { k: 'km', l: 'Distance in km (optional)', type: 'number', v: '' }, { k: 'why', l: 'If it failed or came back: the reason', type: 'text', v: '' }]); if (!v) return;
    if (v.outcome !== 'delivered' && !v.why.trim()) return toast('Say why it failed.'); if (+v.fee < 0 || +v.cost < 0 || +v.km < 0) return toast('Amounts cannot be negative.');
    try { await rpcOrThrow(sb.rpc('bi_delivery_save', { p_order: woId, p_rider: v.rider.trim(), p_arrangement: v.arr, p_fee: +v.fee || 0, p_cost: +v.cost || 0, p_km: v.km === '' ? null : +v.km, p_outcome: v.outcome, p_reason: v.why.trim() })); toast('Delivery recorded.'); V.data = null; } catch (e) { toast(String(e.message || e)); }
  };
  window.BIUI = { page, V, range, sales, tot, findings, chart, controls, note, warn, tbl, explain, grid, kpi, money, num, pctS, keyOf, BIC, load, cost, colOf, delta, dl, csvEsc };
})();
