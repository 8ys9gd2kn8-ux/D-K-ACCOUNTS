/* D&K combined business report: one data model, two writers (Excel and PDF).
   Reads the app's own data (S and its helpers). Changes nothing. No outside libraries: the Excel and PDF files are written here. */
(function () {
  'use strict';
  const nm = e => { try { return nameOf(e) || e; } catch (x) { return e; } };
  const num = v => (v == null || v === '' || isNaN(+v)) ? 0 : +v;
  const r0 = v => Math.round(num(v));
  const sumA = a => a.reduce((x, y) => x + num(y), 0);
  const addMonths = (ym, n) => { let y = +ym.slice(0, 4), m = +ym.slice(5, 7) - 1 + n; y += Math.floor(m / 12); m = ((m % 12) + 12) % 12; return y + '-' + String(m + 1).padStart(2, '0'); };
  const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);

  /* ---------------------------------------------------------------- data model */
  async function build(from, to) {
    const out = [];
    const add = (id, title, note, cols, rows, opt) => out.push(Object.assign({ id, title, note: note || '', cols, rows }, opt || {}));
    const cost = n => (typeof avgOf === 'function' ? avgOf(n) : 0) || 0;
    const P = S.pos.filter(pOk), inP = P.filter(p => p.date >= from && p.date <= to);
    const rev = sumA(inP.map(pTot)), lines = inP.flatMap(p => p.lines || []), ls = lineStats(lines, cost);
    const pf = profit(from, to);

    // 1 summary
    add('summary', 'Summary', 'Period ' + from + ' to ' + to + '. Cost of goods uses each item\'s current average cost, so margins by item are estimates.',
      [{ h: 'Measure' }, { h: 'Value', num: 1 }], [
      ['Sales (till and website)', r0(rev)], ['Number of sales', inP.length], ['Average sale', inP.length ? r0(rev / inP.length) : 0],
      ['Units sold', r0(ls.units)], ['Gross profit on sales (estimate)', r0(ls.gp)],
      ['Total income (books)', r0(pf.ti)], ['Cost of goods sold (books)', r0(pf.cogs)], ['Gross profit (books)', r0(pf.gp)],
      ['Expenses', r0(pf.te)], ['Losses', r0(pf.lt + pf.ls)], ['Net profit before partner salaries', r0(pf.np)],
      ['Customers owe us', r0(sumA(dues('r', to).map(x => x[1]).filter(v => v > 0)))], ['We owe suppliers', r0(sumA(dues('p', to).map(x => x[1]).filter(v => v > 0)))],
      ['Stock value at cost', r0(invVal(to))]]);

    // 2 income statement
    const IS = [];
    Object.entries(pf.inc).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => IS.push(['Income: ' + (k || 'Other'), r0(v)]));
    IS.push(['Total income', r0(pf.ti)], ['Less customer returns', r0(pf.sr)], ['Opening stock', r0(pf.beg)], ['Purchases', r0(pf.pur)], ['Less returned to suppliers', r0(pf.pr)], ['Stock introduced', r0(pf.intro)], ['Less closing stock', r0(pf.end)], ['Cost of goods sold', r0(pf.cogs)], ['Gross profit', r0(pf.gp)]);
    Object.entries(pf.exp).sort((a, b) => b[1] - a[1]).forEach(([k, v]) => IS.push(['Expense: ' + (k || 'Other'), r0(v)]));
    IS.push(['Total expenses', r0(pf.te)], ['Stock losses', r0(pf.ls)]);
    Object.entries(pf.lossO).forEach(([k, v]) => IS.push(['Loss: ' + k, r0(v)]));
    IS.push(['Net profit before partner salaries', r0(pf.np)]);
    add('income', 'Income statement', 'From the books for the period.', [{ h: 'Line' }, { h: 'Amount', num: 1 }], IS);

    // 3 position
    const POS = (S.accounts || []).map(a => [a, r0(bal(a, to))]);
    POS.push(['Customers owe us', r0(sumA(dues('r', to).map(x => x[1]).filter(v => v > 0)))], ['We owe suppliers', r0(sumA(dues('p', to).map(x => x[1]).filter(v => v > 0)))], ['Stock value at cost', r0(invVal(to))], ['Prepaid expenses (paid in advance)', r0(prepaidAt(to))], ['Customer deposits (paid in advance, goods to collect)', r0(depositsAt(to))]);
    add('position', 'Money and position', 'Balances at ' + to + '. Prepaid expenses are an asset; customer deposits are owed in goods until released.', [{ h: 'Item' }, { h: 'Amount', num: 1 }], POS);

    // 4 sales by month (last 12 months to 'to')
    const mTo = to.slice(0, 7), months = Array.from({ length: 12 }, (_, i) => addMonths(mTo, i - 11)), mm = {};
    months.forEach(m => mm[m] = { rev: 0, n: 0, cg: 0 });
    P.forEach(p => { const m = (p.date || '').slice(0, 7); if (mm[m]) { mm[m].rev += pTot(p); mm[m].n++; mm[m].cg += sumA((p.lines || []).map(l => cost(l.item) * num(l.qty))); } });
    add('monthly', 'Sales by month', 'Last 12 months to ' + to + '. Months with no sales history show 0, nothing is invented.', [{ h: 'Month' }, { h: 'Sales', num: 1 }, { h: 'Number of sales', num: 1 }, { h: 'Gross profit (est.)', num: 1 }],
      months.map(m => [m, r0(mm[m].rev), mm[m].n, r0(mm[m].rev - mm[m].cg)]), { chart: { labels: months.map(m => m.slice(2)), values: months.map(m => r0(mm[m].rev)) } });

    // 5 products
    const items = ls.items.slice().sort((a, b) => b.rev - a.rev);
    add('products', 'Sales by product', 'Period ' + from + ' to ' + to + '. Profit is an estimate from current average cost.', [{ h: 'Product' }, { h: 'Units', num: 1 }, { h: 'Sales', num: 1 }, { h: 'Gross profit (est.)', num: 1 }, { h: 'Margin %', num: 1 }],
      items.map(i => [i.name || i.item, r0(i.units), r0(i.rev), r0(i.profit), i.rev > 0 ? Math.round(i.profit / i.rev * 1000) / 10 : 0]));

    // 6 channel
    const ch = { Shop: { r: 0, n: 0 }, Website: { r: 0, n: 0 } };
    inP.forEach(p => { const k = p.web ? 'Website' : 'Shop'; ch[k].r += pTot(p); ch[k].n++; });
    add('channel', 'Sales by channel', '', [{ h: 'Channel' }, { h: 'Sales', num: 1 }, { h: 'Number of sales', num: 1 }], Object.entries(ch).map(([k, v]) => [k, r0(v.r), v.n]));

    // 7 salesperson
    const sp = {};
    inP.forEach(p => { const k = nm(p.by) || 'Unknown'; (sp[k] = sp[k] || { r: 0, n: 0 }); sp[k].r += pTot(p); sp[k].n++; });
    add('salesperson', 'Sales by salesperson', 'Who recorded the sale.', [{ h: 'Salesperson' }, { h: 'Sales', num: 1 }, { h: 'Number of sales', num: 1 }, { h: 'Average sale', num: 1 }],
      Object.entries(sp).sort((a, b) => b[1].r - a[1].r).map(([k, v]) => [k, r0(v.r), v.n, r0(v.r / v.n)]));

    // 8 customers
    const cu = {};
    inP.forEach(p => { const k = p.customer || ''; if (!k) return; const o = cu[k] = cu[k] || { r: 0, n: 0, last: '' }; o.r += pTot(p); o.n++; if (p.date > o.last) o.last = p.date; });
    const anon = inP.filter(p => !p.customer).length;
    add('customers', 'Top customers', 'Only sales linked to a named customer are counted: ' + (inP.length - anon) + ' of ' + inP.length + ' sales in the period. Walk-in sales are left out.',
      [{ h: 'Customer' }, { h: 'Sales', num: 1 }, { h: 'Number of sales', num: 1 }, { h: 'Last purchase' }],
      Object.entries(cu).sort((a, b) => b[1].r - a[1].r).map(([k, v]) => [k, r0(v.r), v.n, v.last]));

    // 9 receivables ageing (first in, first out)
    const names = [...new Set(S.tx.filter(t => t.type === 'invoice' && t.party).map(t => t.party))], AG = [];
    let unapplied = 0;
    names.forEach(n => {
      const invs = S.tx.filter(t => t.type === 'invoice' && t.party === n && t.date <= to).sort((a, b) => (a.date < b.date ? -1 : 1)).map(t => ({ d: t.date, a: num(t.amt) }));
      let cr = sumA(S.tx.filter(t => t.party === n && t.date <= to && (t.type === 'rcpt' || (t.credit && t.type === 'retin') || (t.type === 'loss' && t.kind === 'baddebt'))).map(t => num(t.amt)));
      const b = [0, 0, 0, 0];
      invs.forEach(i => { const use = Math.min(cr, i.a); cr -= use; const left = i.a - use; if (left > 0.004) { const age = daysBetween(i.d, to); b[age <= 30 ? 0 : age <= 60 ? 1 : age <= 90 ? 2 : 3] += left; } });
      unapplied += cr;
      const tot = sumA(b); if (tot > 0.004) AG.push([n, r0(b[0]), r0(b[1]), r0(b[2]), r0(b[3]), r0(tot)]);
    });
    AG.sort((a, b) => b[5] - a[5]);
    add('ageing', 'Unpaid accounts: ageing', 'Age counted from the invoice date to ' + to + '. Payments are applied to the oldest invoice first. ' + (unapplied > 0.5 ? 'Payments not matched to any invoice: ' + r0(unapplied) + '.' : ''),
      [{ h: 'Customer' }, { h: '0 to 30 days', num: 1 }, { h: '31 to 60', num: 1 }, { h: '61 to 90', num: 1 }, { h: 'Over 90', num: 1 }, { h: 'Total owed', num: 1 }], AG);

    // 10 payables
    add('payables', 'What we owe suppliers', 'At ' + to + '.', [{ h: 'Supplier' }, { h: 'Owed', num: 1 }],
      dues('p', to).filter(x => x[1] > 0.004).sort((a, b) => b[1] - a[1]).map(x => [x[0], r0(x[1])]));

    // 11 stock
    const inv = invItems(to).slice().sort((a, b) => a.name < b.name ? -1 : 1), neg = inv.filter(x => x.onhand < -1e-9).length;
    // stock flow
    try {
      const d0 = dsh(from, -1), A = invItems(d0), B = invItems(to), am = {}; A.forEach(o => am[o.name] = o);
      const mv = {}, g = n => mv[n] = mv[n] || { rec: 0, ret: 0, lost: 0, rin: 0 };
      (S.tx || []).forEach(t => { if (t._pos || !t.item || t.date < from || t.date > to) return; const q = +t.qty || 0;
        if ((t.type == 'stock' || t.type == 'stockc' || t.type == 'stockcap') && !procLinked(t)) g(t.item).rec += q;
        else if (t.type == 'retout') g(t.item).ret += q; else if (t.type == 'retin') g(t.item).rin += q; else if (t.type == 'loss') g(t.item).lost += q; });
      (S.grn || []).forEach(gr => { if (gr.date < from || gr.date > to) return; grnLines(gr).forEach(l => { if (l.item) g(l.item).rec += +l.qty || 0; }); });
      const rows = B.map(o => { const a = am[o.name], op = a ? a.onhand : 0, m = mv[o.name] || { rec: 0, ret: 0, lost: 0, rin: 0 };
        const sold = Math.max(0, soldAfter(o.name, '', to) - soldAfter(o.name, '', d0)), adj = o.onhand - (op + m.rec + m.rin - m.ret - sold - m.lost);
        return [o.name, r0(op), r0(m.rec), r0(m.rin), r0(m.ret), r0(sold), r0(m.lost), r0(adj), r0(o.onhand)]; }).filter(r => r.slice(1).some(v => v));
      add('stockflow', 'Stock flow', 'For each item: stock at the start of the period, goods received, customer returns, returns to suppliers, sold, lost, count corrections, and stock at the end. Corrections are what stock counts changed; they balance the row.',
        [{ h: 'Item' }, { h: 'Opening', num: 1 }, { h: 'Received', num: 1 }, { h: 'Customer returns', num: 1 }, { h: 'Returned to supplier', num: 1 }, { h: 'Sold', num: 1 }, { h: 'Lost', num: 1 }, { h: 'Count corrections', num: 1 }, { h: 'Closing', num: 1 }], rows);
    } catch (e) { add('stockflow', 'Stock flow', 'Could not be built: ' + (e && e.message || e), [{ h: 'Note' }], []); }
    // working capital (partners and accountant only: same visibility as Finance)
    try {
      if (['full', 'view', 'acct'].includes(ROLE) && typeof lib === 'function') {
        if (!window.WCAP) await lib('wcap.js?v=5');
        window.WCAP.reportSections(from, to).forEach(s => add(s.id, s.title, s.note, s.cols, s.rows));
      }
    } catch (e) { add('wcap', 'Working capital', 'Could not be built: ' + (e && e.message || e), [{ h: 'Note' }], []); }

    // procurement
    try {
      const PR = (S.preq || []).filter(p => !p.cancelled && p.date >= from && p.date <= to && p.status !== 'draft');
      const gOf = p => (S.grn || []).filter(g => g.preq == p.id);
      const pl = p => p.lines && p.lines.length ? p.lines : [{ item: p.item, desc: p.desc, specTxt: p.specTxt, qty: p.qty, unit: p.unit }];
      const orders = [], bySup = {};
      PR.forEach(p => {
        const G = gOf(p);
        pl(p).forEach(l => {
          const sp = p.lines ? l.spec : p.spec, per = (sp && sp.ut && sp.ut !== 'Piece' && +sp.per > 1) ? +sp.per : 1;
          const gl = G.flatMap(g => grnLines(g)).filter(x => (x.item || x.desc) == (l.item || l.desc));
          const acc = sumA(gl.map(x => +x.qty || 0)), rej = sumA(gl.map(x => +x.rej || 0)), pk = sumA(gl.map(x => x.packs != null ? +x.packs : (+x.qty || 0) / per));
          const ordPcs = (+l.qty || 0) * per;
          orders.push([p.no, p.supplier || '', l.desc || l.item || '', l.specTxt || p.specTxt || '', +l.qty || 0, ordPcs, r0(+l.unit || 0), Math.round((+l.unit || 0) / per * 100) / 100, r0((+l.qty || 0) * (+l.unit || 0)), ({ approved: 'Approved', pending: 'Awaiting approval', rejected: 'Rejected' })[p.status] || p.status || '', Math.round(pk * 100) / 100, acc, rej, Math.max(0, ordPcs - acc - rej)]);
        });
        const k = p.supplier || '(none)', o = bySup[k] = bySup[k] || { n: 0, v: 0, rec: 0, rej: 0 };
        o.n++; o.v += +p.est || 0; o.rec += G.length ? sumA(G.map(g => grnCost(g))) : 0; o.rej += sumA(G.map(g => +g.rej || 0));
      });
      add('procsup', 'Purchasing by supplier', 'Orders raised in the period. Received value counts accepted goods only, at their cost.', [{ h: 'Supplier' }, { h: 'Orders', num: 1 }, { h: 'Ordered value', num: 1 }, { h: 'Received value', num: 1 }, { h: 'Rejected qty', num: 1 }, { h: 'Owed now', num: 1 }],
        Object.keys(bySup).sort().map(k => [k, bySup[k].n, r0(bySup[k].v), r0(bySup[k].rec), bySup[k].rej, r0(supBalance(S.tx, k).bal)]));
      add('procorders', 'Purchase orders in detail', 'One row per ordered item. Packs are boxes, crates, cartons or packs (or single pieces). Stock is counted in pieces: pieces = packs x pieces in each. Outstanding = pieces ordered less accepted less rejected.', [{ h: 'Order' }, { h: 'Supplier' }, { h: 'Item' }, { h: 'Specification' }, { h: 'Packs ordered', num: 1 }, { h: 'Pieces ordered', num: 1 }, { h: 'Price per pack', num: 1 }, { h: 'Cost per piece', num: 1 }, { h: 'Total', num: 1 }, { h: 'Status' }, { h: 'Packs accepted', num: 1 }, { h: 'Pieces accepted', num: 1 }, { h: 'Pieces rejected', num: 1 }, { h: 'Pieces outstanding', num: 1 }], orders);
      const rc = [];
      (S.grn || []).filter(g => g.date >= from && g.date <= to).forEach(g => { const p = S.preq.find(x => x.id == g.preq) || {}; grnLines(g).forEach(l => rc.push([g.no, g.date, p.supplier || '', l.desc || l.item || '', l.specTxt || '', l.packs != null ? +l.packs : (+l.qty || 0), (+l.qty || 0) + (+l.rej || 0), +l.qty || 0, +l.rej || 0, g.cond || '', g.dn || '', g.note || ''])); });
      add('procrecv', 'Goods received', 'Only accepted goods enter stock, counted in pieces.', [{ h: 'Receipt' }, { h: 'Date' }, { h: 'Supplier' }, { h: 'Item' }, { h: 'Specification' }, { h: 'Packs accepted', num: 1 }, { h: 'Pieces delivered', num: 1 }, { h: 'Pieces accepted', num: 1 }, { h: 'Pieces rejected', num: 1 }, { h: 'Condition' }, { h: 'Delivery note' }, { h: 'Note' }], rc);
    } catch (e) { add('procsup', 'Purchasing', 'Could not be built: ' + (e && e.message || e), [{ h: 'Note' }], []); }

    add('stock', 'Stock on hand', 'At ' + to + '. ' + (neg ? neg + ' item(s) are below zero, usually a purchase or receipt under a different spelling; they are valued at 0.' : 'No item is below zero.'),
      [{ h: 'Item' }, { h: 'On hand', num: 1 }, { h: 'Average cost', num: 1 }, { h: 'Value', num: 1 }], inv.map(x => [x.name, Math.round(x.onhand * 100) / 100, r0(x.onhand > 0 ? num(x.val) / x.onhand : cost(x.name)), r0(Math.max(0, num(x.val)))]));

    // 12 forecast
    let fcRows = [], fcNote = '';
    try {
      if (typeof biLoadP === 'function') await biLoadP();
      const B = window.BI, end = to, hist = []; let d = dsh(end, -179); const m = {};
      P.forEach(p => m[p.date] = (m[p.date] || 0) + pTot(p));
      for (let i = 0; i < 180; i++, d = dsh(d, 1)) hist.push(m[d] || 0);
      const nz = hist.findIndex(v => v > 0), s0 = nz < 0 ? [] : hist.slice(nz), fc = B.ts.forecastSeries(s0, { h: 30, period: 7 });
      if (!fc.forecast) fcNote = (fc.notes || []).join(' ') + ' It needs at least 8 days of sales history.';
      else {
        fcRows = fc.forecast.map((x, i) => [dsh(end, i + 1), r0(Math.max(0, x.value))]);
        fcNote = (fc.reliable ? 'Model backtest was acceptable. ' : 'Treat as rough: the model could not be shown to beat a simple average. ') + 'Based on ' + s0.length + ' days of history. This is a projection, not a promise.';
      }
    } catch (e) { fcNote = 'The forecast could not be built here (' + (e && e.message || e) + ').'; }
    const wk = []; for (let i = 0; i < fcRows.length; i += 7) wk.push(['Days ' + (i + 1) + ' to ' + Math.min(i + 7, fcRows.length), r0(sumA(fcRows.slice(i, i + 7).map(x => x[1])))]);
    if (fcRows.length) wk.push(['Next 30 days, total', r0(sumA(fcRows.map(x => x[1])))]);
    add('forecast', 'Forecast: next 30 days', fcNote, [{ h: 'Period' }, { h: 'Projected sales', num: 1 }], wk);
    if (fcRows.length) add('forecastdaily', 'Forecast by day', 'Daily projection.', [{ h: 'Date' }, { h: 'Projected sales', num: 1 }], fcRows, { xlsxOnly: 1 });

    // 13 seasons and events
    const ev = (S.seasons || []).slice().sort((a, b) => (a.start < b.start ? 1 : -1)), EV = [], EI = [];
    ev.forEach(e => {
      const st = evStats(e, S.pos, cost);
      EV.push([e.name || '', e.start || '', e.end || '', st.tx, r0(st.rev), r0(st.gp), e.target > 0 ? r0(e.target) : '', st.ach == null ? '' : Math.round(st.ach), r0(e.expenses || 0), r0(st.contrib)]);
      rankBoth(st.items).slice(0, 5).forEach(i => EI.push([e.name || '', i.name || i.item, r0(i.units), r0(i.rev), r0(i.profit)]));
    });
    add('seasons', 'Seasons and events', 'Each season\'s own sales, compared with its target where one is set. Contribution = gross profit less the season\'s expenses.',
      [{ h: 'Season' }, { h: 'From' }, { h: 'To' }, { h: 'Sales made', num: 1 }, { h: 'Sales', num: 1 }, { h: 'Gross profit', num: 1 }, { h: 'Target', num: 1 }, { h: 'Target met %', num: 1 }, { h: 'Expenses', num: 1 }, { h: 'Contribution', num: 1 }], EV);
    add('seasonitems', 'Best sellers per season', 'Top 5 items in each season by a mix of profit and units.', [{ h: 'Season' }, { h: 'Item' }, { h: 'Units', num: 1 }, { h: 'Sales', num: 1 }, { h: 'Gross profit', num: 1 }], EI);

    // 14 notes
    add('notes', 'How to read this report', '', [{ h: 'Note' }], [
      ['Everything comes from your own records at the time the report was made. Nothing is invented; empty means empty.'],
      ['Gross profit by product and month uses each item\'s current average cost. It is an estimate. The Income statement uses the books.'],
      ['Customer figures count only sales linked to a named customer.'],
      ['The forecast is a statistical projection from past sales. It is shown with its reliability and is not a promise.'],
      ['Generated ' + KD() + ' for ' + from + ' to ' + to + '.']]);
    return out;
  }

  /* ---------------------------------------------------------------- Excel writer (zip, no compression) */
  const enc = new TextEncoder();
  const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return b => { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = t[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }; })();
  function zip(files) {
    const parts = [], cen = []; let off = 0;
    const u16 = n => [n & 255, (n >> 8) & 255], u32 = n => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
    files.forEach(([name, text]) => {
      const nb = enc.encode(name), db = enc.encode(text), crc = CRC(db);
      const lh = new Uint8Array([0x50, 0x4b, 3, 4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(db.length), ...u32(db.length), ...u16(nb.length), ...u16(0)]);
      parts.push(lh, nb, db);
      cen.push(new Uint8Array([0x50, 0x4b, 1, 2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(db.length), ...u32(db.length), ...u16(nb.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nb);
      off += lh.length + nb.length + db.length;
    });
    const cs = cen.reduce((a, b) => a + b.length, 0), end = new Uint8Array([0x50, 0x4b, 5, 6, ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(cs), ...u32(off), ...u16(0)]);
    return new Blob([...parts, ...cen, end], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
  }
  const X = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
  const colL = i => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  function xlsx(sections, meta) {
    const used = new Set(), sheetName = t => { let n = t.replace(/[\[\]:*?\/\\]/g, '-').slice(0, 28).trim() || 'Sheet', k = n, i = 2; while (used.has(k.toLowerCase())) k = n.slice(0, 26) + ' ' + i++; used.add(k.toLowerCase()); return k; };
    const names = sections.map(s => sheetName(s.title));
    const sheets = sections.map(s => {
      const rows = []; const str = (c, v, st) => `<c r="${c}" t="inlineStr" s="${st}"><is><t xml:space="preserve">${X(v)}</t></is></c>`;
      const cell = (ci, ri, v, num) => { const c = colL(ci) + ri; return (typeof v === 'number' && isFinite(v)) ? `<c r="${c}" s="${Number.isInteger(v) ? 4 : 5}"><v>${v}</v></c>` : v === '' || v == null ? '' : str(c, v, 0); };
      rows.push(`<row r="1">${str('A1', s.title, 1)}</row>`);
      rows.push(`<row r="2">${str('A2', s.note || '', 2)}</row>`);
      rows.push(`<row r="4">${s.cols.map((c, i) => str(colL(i) + 4, c.h, 3)).join('')}</row>`);
      s.rows.forEach((r, ri) => rows.push(`<row r="${ri + 5}">${r.map((v, ci) => cell(ci, ri + 5, v)).join('')}</row>`));
      const w = s.cols.map((c, i) => Math.min(60, Math.max(10, String(c.h).length + 2, ...s.rows.slice(0, 200).map(r => String(r[i] == null ? '' : r[i]).length + 2))));
      return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="4" topLeftCell="A5" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${w.map((x, i) => `<col min="${i + 1}" max="${i + 1}" width="${x}" customWidth="1"/>`).join('')}</cols><sheetData>${rows.join('')}</sheetData></worksheet>`;
    });
    const files = [
      ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
      ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
      ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${X(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
      ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
      ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font><font><i/><sz val="10"/><color rgb="FF666666"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E1F2"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="0" fontId="3" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="3" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`]
    ];
    sheets.forEach((x, i) => files.push(['xl/worksheets/sheet' + (i + 1) + '.xml', x]));
    return zip(files);
  }

  /* ---------------------------------------------------------------- PDF writer (Helvetica, no outside library) */
  function pdf(sections, meta) {
    let W = 595, H = 842, M = 40, CW = W - 2 * M, curLand = false;
    const lat = s => String(s == null ? '' : s).replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, '-').replace(/…/g, '...').replace(/[^\x20-\x7e\xa0-\xff]/g, '?');
    const esc = s => lat(s).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
    const tw = (s, sz, b) => { let w = 0; for (const ch of lat(s)) w += /[0-9]/.test(ch) ? .556 : ch === ' ' ? .278 : /[A-Z]/.test(ch) ? (b ? .72 : .67) : /[iljI.,:;'|!]/.test(ch) ? .26 : /[mwMW]/.test(ch) ? .8 : b ? .58 : .53; return w * sz; };
    const fmt = (v, c) => typeof v === 'number' ? (Number.isInteger(v) ? v.toLocaleString('en-US') : v.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 2 })) : lat(v);
    const clip = (s, w, sz, b) => { s = lat(s); if (tw(s, sz, b) <= w) return s; while (s.length > 1 && tw(s + '...', sz, b) > w) s = s.slice(0, -1); return s + '...'; };
    const pages = []; let cur = null, y = 0;
    const np = land => { land = !!land; curLand = land; W = land ? 842 : 595; H = land ? 595 : 842; CW = W - 2 * M; cur = []; cur.dims = [W, H]; pages.push(cur); y = M + 10; };
    const T = (x, yy, s, sz, b, al) => { const w = tw(s, sz, b); const xx = al === 'r' ? x - w : x; cur.push(`BT /${b ? 'F2' : 'F1'} ${sz} Tf ${xx.toFixed(1)} ${(H - yy).toFixed(1)} Td (${esc(s)}) Tj ET`); };
    const RECT = (x, yy, w, h, g) => cur.push(`${g} g ${x.toFixed(1)} ${(H - yy - h).toFixed(1)} ${w.toFixed(1)} ${h.toFixed(1)} re f 0 g`);
    const LINE = (yy, g) => cur.push(`${g} G 0.5 w ${M} ${(H - yy).toFixed(1)} m ${W - M} ${(H - yy).toFixed(1)} l S 0 G`);
    const wrap = (s, w, sz) => { const out = []; let line = ''; String(s).split(/\s+/).flatMap(wd => { if (tw(wd, sz) <= w) return [wd]; const parts = []; let c = ''; for (const ch of wd) { if (tw(c + ch, sz) > w && c) { parts.push(c); c = ch; } else c += ch; } if (c) parts.push(c); return parts; }).forEach(wd => { const t = line ? line + ' ' + wd : wd; if (tw(t, sz) > w && line) { out.push(line); line = wd; } else line = t; }); if (line) out.push(line); return out; };
    // cover
    np(); const BR = window.DKB; if (BR && BR.logo) { cur.push(`q 66 0 0 66 ${M} ${(H - y - 68).toFixed(1)} cm /Im1 Do Q`); const EX = window.DKP ? new window.DKP.Doc() : null, C = (t, yy, sz, b) => T(W / 2 - (EX ? EX.tw(t, sz, { b: b }) : tw(t, sz, b)) / 2, yy, t, sz, b); C('D&K BEVERAGES', y + 32, 28, 1); BR.lines.forEach((l, i) => C(l, y + 49 + i * 11.5, 9, 0)); y += 88; LINE(y, .5); y += 14; } else { T(M, y + 30, 'D&K BEVERAGES', 28, 1); y += 36; }
    T(M, y + 24, 'Combined business report', 18, 0); y += 54;
    T(M, y, 'Period: ' + meta.from + ' to ' + meta.to, 12); y += 18; T(M, y, 'Generated: ' + meta.generated, 12); y += 18; T(M, y, 'Prepared by: ' + (meta.by || ''), 12); y += 30;
    wrap('This report gathers the income statement, sales, customers, unpaid accounts, stock, the 30 day forecast and seasons in one place. It is made from your own records. Estimates are labelled. The Excel version has every row.', CW, 11).forEach(l => { T(M, y, l, 11); y += 15; });
    y += 15; T(M, y, 'Contents', 13, 1); y += 18;
    sections.filter(s => !s.xlsxOnly).forEach((s, i) => { T(M + 6, y, (i + 1) + '. ' + s.title, 11); y += 15; });
    sections.filter(s => !s.xlsxOnly).forEach(s => {
      const land = s.cols.length > 6; if (!cur || land !== curLand || y > H - M - 190 || s.chart) np(land); else y += 18;
      T(M, y + 6, s.title, 16, 1); y += 24;
      if (s.note) wrap(s.note, CW, 9.5).forEach(l => { T(M, y, l, 9.5); y += 12; });
      y += 8;
      if (s.chart) { // simple bar chart
        const ch = s.chart, mx = Math.max(1, ...ch.values), bh = 100, bw = CW / ch.values.length;
        ch.values.forEach((v, i) => { const h = v / mx * bh; RECT(M + i * bw + 3, y + bh - h, bw - 6, Math.max(h, .5), .35); T(M + i * bw + bw / 2, y + bh + 11, ch.labels[i], 7.5, 0, 'r'); });
        T(M, y - 2, 'Sales per month (highest bar = ' + mx.toLocaleString('en-US') + ')', 8.5); y += bh + 26;
      }
      const rows = s.rows.slice(0, 250), more = s.rows.length - rows.length, nc = s.cols.length;
      if (!rows.length) { T(M, y, 'Nothing to show for this period.', 10); y += 16; return; }
      let SZ = nc > 9 ? 7 : nc > 6 ? 8 : 9; const PAD = 8; let cw;
      for (let attempt = 0; attempt < 3; attempt++) {
        const nat = s.cols.map((c, i) => Math.max(tw(c.h, SZ, 1), ...rows.map(r => tw(fmt(r[i]), SZ))) + PAD * 2);
        const numW = s.cols.map((c, i) => c.num ? Math.min(nat[i], 150) : 0), tcols = s.cols.map((c, i) => i).filter(i => !s.cols[i].num);
        const want = tcols.map(i => Math.min(nat[i], 230)), free = CW - sumA(numW);
        cw = s.cols.map((c, i) => c.num ? numW[i] : 0);
        if (!tcols.length) { const sc = CW / sumA(cw); cw = cw.map(x => x * sc); break; }
        const need = sumA(want);
        if (need <= free) { tcols.forEach((i, k) => cw[i] = want[k]); cw[tcols[0]] += free - need; break; }
        const minT = 48 * tcols.length;
        if (free >= minT || attempt == 2 || SZ <= 6.5) { const sc = Math.max(free, minT) / need; tcols.forEach((i, k) => cw[i] = want[k] * sc); break; }
        SZ -= 1;
      }
      const xs = []; let ax = M; cw.forEach(w => { xs.push(ax); ax += w; });
      const cell = (i, str, b) => s.cols[i].num ? [str] : wrap(str, cw[i] - PAD * 2 + 4, SZ);
      const header = () => {
        const hl = s.cols.map((c, i) => wrap(c.h, cw[i] - PAD * 2 + 4, SZ)), hh = Math.max(...hl.map(l => l.length)) * 11 + 6;
        RECT(M, y - 9, CW, hh, .86);
        s.cols.forEach((c, i) => hl[i].forEach((l, k) => c.num ? T(xs[i] + cw[i] - PAD, y + k * 11, l, SZ, 1, 'r') : T(xs[i] + PAD / 2 + 2, y + k * 11, l, SZ, 1)));
        y += hh - 2;
      };
      header();
      rows.forEach((r, ri) => {
        const cl = r.map((v, i) => s.cols[i].num ? [fmt(v)] : wrap(fmt(v), cw[i] - PAD * 2 + 4, SZ)), n = Math.max(...cl.map(l => l.length)), rh = n * 11 + 5;
        if (y + rh > H - M - 24) { np(curLand); T(M, y + 6, s.title + ' (continued)', 11, 1); y += 24; header(); }
        if (ri % 2) RECT(M, y - 9, CW, rh, .965);
        cl.forEach((ls_, i) => ls_.forEach((l, k) => s.cols[i].num ? T(xs[i] + cw[i] - PAD, y + k * 11, l, SZ, 0, 'r') : T(xs[i] + PAD / 2 + 2, y + k * 11, l, SZ)));
        y += rh;
      });
      LINE(y - 6, .6); y += 4;
      if (more > 0) { T(M, y + 6, '... and ' + more + ' more rows. See the Excel file for every row.', 9); y += 18; }
    });
    // footers
    const N = pages.length; pages.forEach((p, i) => { cur = p; W = p.dims[0]; H = p.dims[1]; T(M, H - 22, 'D&K Beverages combined report ' + meta.from + ' to ' + meta.to, 8); T(W - M, H - 22, 'Page ' + (i + 1) + ' of ' + N, 8, 0, 'r'); });
    // assemble
    const objs = []; const addO = s => { objs.push(s); return objs.length; };
    addO('<< /Type /Catalog /Pages 2 0 R >>'); addO('PAGES'); addO('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>'); addO('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>'); let imRes = ''; if (window.DKB && window.DKB.logo) { const bin = atob(window.DKB.logo.split(',')[1]); addO(`<< /Type /XObject /Subtype /Image /Width 220 /Height 220 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bin.length} >>\nstream\n${bin}\nendstream`); imRes = ' /XObject << /Im1 5 0 R >>'; }
    const kids = [];
    pages.forEach(p => { const body = p.join('\n'); const c = addO(`<< /Length ${body.length} >>\nstream\n${body}\nendstream`); const pg = addO(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${p.dims[0]} ${p.dims[1]}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${imRes} >> /Contents ${c} 0 R >>`); kids.push(pg + ' 0 R'); });
    objs[1] = `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${kids.length} >>`;
    let out = '%PDF-1.4\n', offs = [];
    objs.forEach((o, i) => { offs.push(out.length); out += (i + 1) + ' 0 obj\n' + o + '\nendobj\n'; });
    const xr = out.length; out += 'xref\n0 ' + (objs.length + 1) + '\n0000000000 65535 f \n' + offs.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('') + 'trailer\n<< /Size ' + (objs.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xr + '\n%%EOF';
    const u8 = new Uint8Array(out.length); for (let i = 0; i < out.length; i++) u8[i] = out.charCodeAt(i) & 255;
    return new Blob([u8], { type: 'application/pdf' });
  }

  window.COMB = { build, xlsx, pdf };
})();
