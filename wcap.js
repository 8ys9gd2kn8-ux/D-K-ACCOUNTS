/* Working capital management (Analysis > Working capital).
   Read-only: it only calculates from the books already in the app. It writes nothing to the database.
   Concepts follow the Working Capital Management chapter (gross and net working capital, permanent and temporary
   working capital, cash conversion cycle, motives for holding cash, financing policies). */
(function () {
  'use strict';
  const g = window;
  const sumA = a => a.reduce((x, y) => x + y, 0);
  const ddf = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
  const dsh = (d, n) => new Date(Date.parse(d + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
  const isSav = a => ((S.acctTypes || {})[a]) === 'Savings';
  const R0 = x => Math.round(x || 0);
  const CASHOUT = ['expense', 'salary', 'pay', 'loanpay', 'stock', 'retin'];   // money leaving for running the business
  const SETK = () => 'pb_wc_' + (typeof ME === 'string' ? ME : '');

  /* ---------- settings the partners can change on the page ---------- */
  function settings() {
    let s = {}; try { s = JSON.parse(localStorage.getItem(SETK()) || '{}') || {}; } catch (e) { }
    const num = (v, d) => (v === '' || v == null || isNaN(+v) || +v < 0) ? d : +v;
    return { cover: (s.cover === '' || s.cover == null || isNaN(+s.cover) || +s.cover < 0) ? '' : +s.cover, buf: num(s.buf, 7), reserve: num(s.reserve, 0) };
  }
  function saveSet(k, v) { const s = settings(); s[k] = v; try { localStorage.setItem(SETK(), JSON.stringify(s)); } catch (e) { } }

  /* ---------- loan instalments (W3: instalments due within 12 months count as current) ---------- */
  function loanParts(d) {
    let st = 0, lt = 0;
    (S.loans || []).forEach(l => {
      if (!l.start || l.start > d) return;
      const bal = Math.max(0, loanBal(l.id, d)); let due = 0, prin = 0;
      if (isComp(l)) { const g = loanLedger(l, d < TD() ? d : TD()), mt = lnMat(l), soon = mt <= dsh(d, 365), x = Math.min(bal, g.I + (soon ? Math.max(0, g.P) : 0)); st += x; lt += Math.max(0, bal - x); return; }
      try {
        sched(l).forEach(x => {
          const paid = S.tx.some(t => t.type === 'loanpay' && t.loan == l.id && t.inst == x.k && t.date <= d);
          if (!paid && x.due <= dsh(d, 365)) { due += x.pay; prin += x.p; }
        });
      } catch (e) { }
      st += Math.min(due, bal + 0); lt += Math.max(0, bal - Math.min(prin, bal));
    });
    return { st, lt };
  }

  /* ---------- one day's picture (same definitions as the Balance Sheet report) ---------- */
  const memo = {};
  function snap(d) {
    const key = d + '|' + S.tx.length + '|' + (S.grn || []).length + '|' + (S.pos || []).length;
    if (memo[key]) return memo[key];
    const accts = S.accounts || [], cashA = accts.filter(a => !isSav(a)), savA = accts.filter(isSav);
    const cash = sumA(cashA.map(a => bal(a, d))), saved = sumA(savA.map(a => bal(a, d)));
    const rec = sumA(dues('r', d).map(x => x[1])), pay = sumA(dues('p', d).map(x => x[1]));
    const shop = shopDue(d), stock = invVal(d), lp = loanParts(d), prepaid = prepaidAt(d), dep = depositsAt(d);
    const CA = cash + rec + shop + stock + prepaid, CL = pay + lp.st + dep;
    const loans = sumA((S.loans || []).map(l => loanBal(l.id, d)));
    const TA = cash + saved + rec + shop + stock + prepaid, equity = TA - pay - loans - dep;
    const o = { d, cash, saved, rec, shop, stock, prepaid, dep, CA, pay, stl: lp.st, ltl: lp.lt, CL, nwc: CA - CL, loans, TA, equity };
    if (Object.keys(memo).length > 400) Object.keys(memo).forEach(k => delete memo[k]);
    return (memo[key] = o);
  }

  /* ---------- the cash cycle for a period ---------- */
  function cycle(from, to) {
    const n = ddf(to, from) + 1, a = snap(dsh(from, -1)), b = snap(to), p = profit(from, to);
    const L = S.tx.filter(t => t.date >= from && t.date <= to);
    const credit = sumA(L.filter(t => t.type === 'invoice').map(t => +t.amt)), purch = sumA(L.filter(t => t.type === 'stock' || t.type === 'stockc').map(t => +t.amt));
    const aStock = (a.stock + b.stock) / 2, aRec = (a.rec + b.rec) / 2, aPay = (a.pay + b.pay) / 2;
    const dio = p.cogs > 0 ? Math.max(0, aStock / p.cogs * n) : null, dso = credit > 0 ? Math.max(0, aRec / credit * n) : null, dpo = purch > 0 ? Math.max(0, aPay / purch * n) : null;
    const ccc = (dio || 0) + (dso || 0) - (dpo || 0);
    const out = sumA(L.filter(t => CASHOUT.includes(t.type) && t.acct && !isSav(t.acct)).map(t => ca(t)));
    return { from, to, n, dio, dso, dpo, ccc, credit, purch, cogs: p.cogs, out, daily: out / n };
  }

  /* ---------- the least cash to leave in circulation ---------- */
  function minCash(from, to, st) {
    const c = cycle(from, to), cover = st.cover === '' ? Math.max(7, Math.round(c.ccc)) : st.cover;
    const min = c.daily * (cover + st.buf) + st.reserve, cash = snap(to).cash;
    return { ...c, cover, auto: st.cover === '', buf: st.buf, reserve: st.reserve, min, cash, gap: cash - min, transaction: c.daily * cover, precaution: c.daily * st.buf };
  }

  /* ---------- everything the page and the report need ---------- */
  function compute(from, to, st) {
    st = st || settings();
    const end = snap(to), start = snap(dsh(from, -1));
    const n = ddf(to, from) + 1, N = Math.min(40, n), pts = [];
    for (let i = 0; i < N; i++) pts.push(N === 1 ? to : dsh(from, Math.round(i * (n - 1) / (N - 1))));
    const series = pts.map(d => snap(d));
    const nw = series.map(s => s.nwc), perm = Math.min(...nw), peak = Math.max(...nw);
    const sel = minCash(from, to, st), m3 = minCash(dsh(to, -89), to, st);
    const ltf = end.equity + end.ltl, perm0 = Math.max(0, perm), temp = Math.max(0, peak - perm);
    let policy, why;
    if (ltf >= perm0 + temp) { policy = 'Conservative'; why = 'Long-term funds (partners’ capital, retained profit and long-term loans) are enough to cover the permanent working capital and even the seasonal peaks. Safest, but some money may sit idle.'; }
    else if (ltf >= perm0) { policy = 'Matching'; why = 'Long-term funds cover the permanent working capital, and short-term money covers the seasonal extra. This is the balanced approach.'; }
    else { policy = 'Aggressive'; why = 'Part of the permanent working capital is being carried by short-term money (supplier credit or short loans). That is riskier: if suppliers want payment quickly, cash can run short.'; }
    return { from, to, n, st, end, start, series, pts, perm, peak, perm0, temp, sel, m3, ltf, policy, why,
      ratios: { current: end.CL > 0 ? end.CA / end.CL : null, quick: end.CL > 0 ? (end.CA - end.stock) / end.CL : null, cash: end.CL > 0 ? end.cash / end.CL : null } };
  }

  /* ---------- action lists (chapter: collect faster, delay vendor payments, watch stock) ---------- */
  function actions(to) {
    const owed = (typeof custList === 'function' ? custList() : []).filter(a => a.out > 0.5).sort((a, b) => b.overdue - a.overdue || b.out - a.out).slice(0, 8);
    const sup = dues('p', to).filter(x => x[1] > 0.5).sort((a, b) => b[1] - a[1]).slice(0, 8);
    const last = {}; (S.pos || []).forEach(p => (p.lines || []).forEach(l => { if (l.item && (!last[l.item] || p.date > last[l.item])) last[l.item] = p.date; }));
    const cut = dsh(to, -60), slow = invItems(to).filter(x => x.onhand > 0 && x.val > 0 && (!last[x.name] || last[x.name] < cut)).sort((a, b) => b.val - a.val).slice(0, 8)
      .map(x => ({ name: x.name, qty: Math.round(x.onhand * 100) / 100, val: x.val, last: last[x.name] || '' }));
    return { owed, sup, slow };
  }

  /* ---------- plain-language readings ---------- */
  const verdictRatio = (v, good, ok) => v == null ? 'no short-term bills at the moment' : v >= good ? 'comfortable' : v >= ok ? 'acceptable but watch it' : 'tight, short-term bills are close to or above what you hold';

  /* ---------- page ---------- */
  function page() {
    const U = window.BIUI; if (!U) return '<p class="mut">Loading…</p>';
    const r = U.range(), d = compute(r.from, r.to), st = d.st, money = U.money, num = U.num, e = d.end, D = x => x == null ? '–' : num(x, 0) + ' days';
    let h = U.controls();
    h += U.note('Working capital is the money tied up in running the shop day to day: what you hold (cash, what customers owe, stock) less what you must pay soon (suppliers, loan instalments). Figures as at ' + r.to + '. Prepaid expenses and customer deposits (goods paid for but not yet collected) are included. Savings accounts are set aside and are not counted as cash.');
    /* 1 least cash */
    const s = d.sel, m = d.m3, col = x => x.gap >= 0 ? '#2b7a78' : '#c0562f';
    h += `<div class="card"><b>Least cash to leave in circulation</b>
      <div class="mut" style="font-size:12px;margin:2px 0 8px">Cash that should stay available to pay suppliers, expenses and loans while stock is being sold and customers are paying. An estimate from your own records.</div>
      <div class="mut" style="font-size:12px;margin-bottom:4px">This period: ${esc(s.from)} to ${esc(s.to)} (${s.n} days). Last 3 months: ${esc(m.from)} to ${esc(m.to)} (90 days).</div>
      ${U.tbl(['', 'This period', '3 months'], [
      ['Cash going out', money(s.out), money(m.out)],
      ['Average per day', money(s.daily), money(m.daily)],
      ['Days to cover' + (s.auto ? ' (auto)' : ' (yours)'), num(s.cover, 0), num(m.cover, 0)],
      ['Running costs', money(s.transaction), money(m.transaction)],
      ['+ Buffer (' + num(st.buf, 0) + ' days)', money(s.precaution), money(m.precaution)],
      ['+ Your reserve', money(st.reserve), money(st.reserve)],
      ['<b>Least cash to keep</b>', '<b>' + money(s.min) + '</b>', '<b>' + money(m.min) + '</b>'],
      ['Cash you hold', money(s.cash), money(m.cash)],
      ['<b>' + (s.gap >= 0 ? 'Spare cash' : 'Shortfall') + '</b>', `<b style="color:${col(s)}">${money(Math.abs(s.gap))}</b>`, `<b style="color:${col(m)}">${money(Math.abs(m.gap))}</b>`]])}
      <div class="mut" style="font-size:11px">“Days to cover (auto)” is the cash conversion cycle, at least 7 days. Green means spare cash; red means a shortfall.</div>
      <div style="margin-top:8px">${s.gap >= 0 ? `You hold about <b>${money(s.gap)}</b> more than the minimum. That much could be used (for example to buy stock ahead of a season) without putting day-to-day payments at risk.` : `You hold about <b>${money(-s.gap)}</b> less than the minimum. Collect from customers, delay supplier payments where there is no penalty, or hold back drawings until the gap closes.`}</div>
      <div class="seg noprint" style="flex-wrap:wrap;margin-top:10px"><label class="mut" style="font-size:12px">Days to cover<br><input type="number" min="0" placeholder="auto" value="${st.cover === '' ? '' : st.cover}" onchange="wcSet('cover',this.value)" style="width:90px"></label>
      <label class="mut" style="font-size:12px">Buffer days<br><input type="number" min="0" value="${st.buf}" onchange="wcSet('buf',this.value)" style="width:90px"></label>
      <label class="mut" style="font-size:12px">Opportunity reserve (UGX)<br><input type="number" min="0" value="${st.reserve}" onchange="wcSet('reserve',this.value)" style="width:140px"></label></div>
      <div class="mut" style="font-size:11px">Leave “days to cover” empty to use the cash conversion cycle automatically. These settings are saved on this device.</div></div>`;
    /* 2 position */
    h += U.grid(U.kpi('Gross working capital', e.CA, d.start.CA, money, false, 'all current assets') + U.kpi('Current liabilities', e.CL, d.start.CL, money, true, 'suppliers, deposits, loan instalments due in 12 months') + U.kpi('Net working capital', e.nwc, d.start.nwc, money, false, 'assets less liabilities') + U.kpi('Cash you hold', e.cash, d.start.cash, money, false, 'excluding savings'));
    h += `<div class="card"><b>Working capital position on ${esc(r.to)}</b>${U.tbl(['Current assets', 'Amount'], [['Cash and mobile money (not savings)', money(e.cash)], ['Customers owe us (debtors)', money(e.rec)], ['Shop takings not yet paid in', money(e.shop)], ['Stock at average cost', money(e.stock)], ['Prepaid expenses (paid in advance)', money(e.prepaid)], ['<b>Gross working capital</b>', '<b>' + money(e.CA) + '</b>']])}
      ${U.tbl(['Current liabilities', 'Amount'], [['We owe suppliers (creditors)', money(e.pay)], ['Customer deposits (paid in advance, goods to collect)', money(e.dep)], ['Loan instalments due within 12 months', money(e.stl)], ['<b>Current liabilities</b>', '<b>' + money(e.CL) + '</b>']])}
      <div style="font-size:16px;margin:8px 0"><b>Net working capital: ${money(e.nwc)}</b> ${e.nwc >= 0 ? '(positive: assets exceed short-term bills)' : '(negative: short-term bills exceed what you hold)'}</div>
      ${U.tbl(['Ratio', 'Value', 'Reading'], [['Current ratio', d.ratios.current == null ? '–' : num(d.ratios.current, 2), verdictRatio(d.ratios.current, 1.5, 1)], ['Quick ratio (without stock)', d.ratios.quick == null ? '–' : num(d.ratios.quick, 2), verdictRatio(d.ratios.quick, 1, .7)], ['Cash ratio', d.ratios.cash == null ? '–' : num(d.ratios.cash, 2), verdictRatio(d.ratios.cash, .5, .2)]])}
      ${e.saved ? U.note('Set aside in savings accounts and not counted: ' + money(e.saved) + '.') : ''}</div>`;
    /* 3 cycle */
    h += `<div class="card"><b>Working capital cycle for ${esc(s.from)} to ${esc(s.to)}</b><div class="mut" style="font-size:12px">Cash → stock → sales (some on credit) → customers pay → cash. The cash conversion cycle is how many days your money is tied up.</div>
      ${U.tbl(['Step', 'Days'], [['Days stock is held', s.dio == null ? 'no sales cost' : D(s.dio)], ['Days customers take to pay', s.dso == null ? 'no credit sales' : D(s.dso)], ['Days we take to pay suppliers', s.dpo == null ? 'no purchases' : D(s.dpo)], ['<b>Cash conversion cycle</b>', '<b>' + D(s.ccc) + '</b>']])}
      ${U.note('Stock days = average stock ÷ cost of goods sold × days. Customer days = average debtors ÷ credit sales × days. Supplier days = average creditors ÷ purchases × days. Cycle = stock days + customer days − supplier days.')}
      ${U.note('A shorter cycle frees cash. Sell stock faster, collect sooner, or negotiate longer terms with suppliers.')}</div>`;
    /* 4 permanent vs temporary */
    h += `<div class="card"><b>Permanent and temporary working capital</b>
      ${U.chart('wc_nwc', { type: 'line', title: 'Net working capital through the period', labels: d.pts, series: [{ name: 'Net working capital', values: d.series.map(x => x.nwc) }, { name: 'Permanent level (lowest point)', values: d.pts.map(() => d.perm), color: '#c0562f' }, { name: 'Cash', values: d.series.map(x => x.cash), color: '#2b7a78' }], fmt: v => num(v, 0), types: false })}
      ${U.tbl(['', 'Amount'], [['Permanent working capital (the lowest level reached)', money(d.perm)], ['Temporary / seasonal working capital (peak above the lowest level)', money(d.temp)], ['Highest level reached', money(d.peak)]])}
      ${U.note('Permanent working capital is what the business always needs. Temporary is the extra needed in busy periods. Sampled at up to 40 dates across the period.')}</div>`;
    /* 5 financing */
    h += `<div class="card"><b>How is it financed? (${esc(d.policy)} approach)</b><div>${esc(d.why)}</div>
      ${U.tbl(['', 'Amount'], [['Partners’ capital and retained profit', money(e.equity)], ['Long-term loans (balance beyond 12 months)', money(e.ltl)], ['<b>Long-term funds</b>', '<b>' + money(d.ltf) + '</b>'], ['Permanent working capital', money(d.perm0)], ['Permanent + seasonal peak', money(d.perm0 + d.temp)]])}
      ${U.note('Fixed assets (shop fittings, vehicles) are not recorded in the app, so none is deducted from long-term funds. If you own such assets, the real cover is smaller.')}</div>`;
    /* 6 actions */
    const A = actions(r.to);
    h += `<div class="card"><b>What to do to keep cash moving</b>
      <div class="mut" style="margin:6px 0 2px"><b>Collect faster.</b> Customers who owe the most or are overdue:</div>${A.owed.length ? U.tbl(['Customer', 'Owes', 'Overdue', 'Days late'], A.owed.map(a => [esc(a.name), money(a.out), money(a.overdue), a.oldest ? num(a.oldest, 0) : '–'])) : U.note('No customer owes anything.')}
      <div class="mut" style="margin:10px 0 2px"><b>Delay payments to suppliers</b> where there is no penalty or discount for paying early. We owe:</div>${A.sup.length ? U.tbl(['Supplier', 'Owed'], A.sup.map(x => [esc(x[0]), money(x[1])])) : U.note('Nothing is owed to suppliers.')}
      <div class="mut" style="margin:10px 0 2px"><b>Free cash from slow stock</b> (no shop sale for 60 days):</div>${A.slow.length ? U.tbl(['Item', 'On hand', 'Cash tied up', 'Last sold'], A.slow.map(x => [esc(x.name), num(x.qty, 2), money(x.val), esc(x.last || 'never recorded')])) : U.note('No slow stock found.')}</div>`;
    h += U.explain('Least cash to leave in circulation', 'daily cash out × (cover days + buffer days) + opportunity reserve', 'Cash out = expenses, salaries, supplier payments, cash stock purchases, loan payments and customer refunds from non-savings accounts. Cover days = cash conversion cycle (at least 7 unless you set it). Buffer = precaution days. Reserve = money you want ready to buy stock cheaply.', 'The chapter lists four reasons to hold cash: to pay routine costs (transaction), for surprises (precaution), to grab bargains (speculative) and to compensate banks. The first three are in this number. Partner drawings are not included, because they are optional.') +
      U.explain('Working capital', 'Gross = current assets; Net = current assets − current liabilities', 'Current assets: cash, debtors, shop takings not paid in, stock. Current liabilities: creditors and loan instalments due within 12 months.', 'The same balances as the Balance Sheet report, so the figures agree with it.');
    return h;
  }
  g.wcSet = (k, v) => { saveSet(k, v === '' && k !== 'cover' ? 0 : v); show(); };

  /* ---------- rows for the combined report ---------- */
  function reportSections(from, to) {
    const d = compute(from, to), e = d.end, s = d.sel, m = d.m3, dy = x => x == null ? 'n/a' : String(R0(x));
    return [
      { id: 'wcap', title: 'Working capital', note: 'As at ' + to + '. Same balances as the Balance Sheet. Savings accounts are not counted as cash. Prepaid expenses and customer deposits are included.', cols: [{ h: 'Measure' }, { h: 'Value', num: 1 }], rows: [
        ['Cash and mobile money (not savings)', R0(e.cash)], ['Customers owe us', R0(e.rec)], ['Shop takings not yet paid in', R0(e.shop)], ['Stock at average cost', R0(e.stock)], ['Prepaid expenses', R0(e.prepaid)], ['Gross working capital', R0(e.CA)],
        ['We owe suppliers', R0(e.pay)], ['Customer deposits (goods to collect)', R0(e.dep)], ['Loan instalments due within 12 months', R0(e.stl)], ['Current liabilities', R0(e.CL)], ['Net working capital', R0(e.nwc)],
        ['Current ratio', d.ratios.current == null ? 'n/a' : Math.round(d.ratios.current * 100) / 100], ['Quick ratio', d.ratios.quick == null ? 'n/a' : Math.round(d.ratios.quick * 100) / 100],
        ['Days stock is held', dy(s.dio)], ['Days customers take to pay', dy(s.dso)], ['Days we take to pay suppliers', dy(s.dpo)], ['Cash conversion cycle (days)', dy(s.ccc)],
        ['Permanent working capital (lowest level)', R0(d.perm)], ['Temporary working capital (seasonal peak)', R0(d.temp)], ['Financing approach', d.policy]] },
      { id: 'wcmin', title: 'Least cash to keep in circulation', note: 'Daily cash out × (cover days + buffer days) + opportunity reserve. An estimate from the books.', cols: [{ h: 'Measure' }, { h: 'Selected period', num: 1 }, { h: 'Last 3 months', num: 1 }], rows: [
        ['Cash going out', R0(s.out), R0(m.out)], ['Average per day', R0(s.daily), R0(m.daily)], ['Days to cover', R0(s.cover), R0(m.cover)], ['Buffer days', R0(s.buf), R0(m.buf)], ['Opportunity reserve', R0(s.reserve), R0(m.reserve)],
        ['Least cash to keep in circulation', R0(s.min), R0(m.min)], ['Cash held (not savings)', R0(s.cash), R0(m.cash)], ['Spare cash (+) or shortfall (-)', R0(s.gap), R0(m.gap)]] }
    ];
  }

  g.WCAP = { page, compute, snap, cycle, minCash, settings, reportSections, actions };
})();
