/* Partners' Books - Inventory control, Stage 1 (shadow mode). Loaded on demand by the management page.
   Everything here reads or writes ONLY the new inv_* tables. It never changes the app's own stock, records, products or the website.
   The database re-checks the signed-in role on every action; hiding a button here is only a convenience.
   Functions starting ivx are the buttons. */
(function(){
'use strict';
const IV={tab:'over',loaded:false,loading:false,err:'',items:[],alias:[],sup:[],onh:{},log:null,cost:[],corr:[],aud:[],rec:null,busy:false,q:'',unm:[]};
const TABS={full:['over','items','names','sup','cmp','cnt','cost'],view:['over','items','names','sup','cmp','cost'],acct:['over','items','names','sup','cmp','cost'],stock:['items','cnt'],proc:['items','sup','cost'],shop:['cost']};
const TL={over:'Overview',items:'Stock items',names:'Names',sup:'Suppliers',cmp:'Compare',cnt:'Stocktake',cost:'Costs and fixes'};
const myTabs=()=>TABS[ROLE]||[];
const isP=()=>ROLE==='full';
const canCount=()=>ROLE==='full'||ROLE==='stock';
const canCost=()=>['full','acct','proc','shop'].includes(ROLE);
const dt=d=>{if(!d)return '';try{return new Date(d).toLocaleString('en-GB',{timeZone:'Africa/Kampala',day:'numeric',month:'short',year:'2-digit',hour:'2-digit',minute:'2-digit'})}catch(e){return String(d)}};
const dd=d=>{if(!d)return '';try{return new Date(d+'T12:00:00').toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'2-digit'})}catch(e){return String(d)}};
const n0=x=>Math.round((+x||0)*100)/100;
const ugx=x=>'UGX '+Math.round(+x||0).toLocaleString('en-US');
const msg=e=>{const m=String((e&&e.message)||e||'');
  if(/duplicate key|unique/i.test(m))return 'That name is already used.';
  if(/row-level security|permission denied/i.test(m))return 'Your role is not allowed to do that.';
  if(/does not exist|schema cache|Could not find/i.test(m))return 'The inventory tables are not installed yet.';
  if(/check constraint/i.test(m))return 'One of the values is not allowed (check numbers and reasons).';
  return m.slice(0,160)};
async function rows(q){const r=await q;if(r.error)throw r.error;return r.data||[]}
async function rpc(fn,a){const r=await sb.rpc(fn,a||{});if(r.error)throw r.error;return r.data}

async function load(){
  IV.err='';
  try{
    const staff=['full','view','acct','stock','proc'].includes(ROLE);
    const j=[];
    if(staff){
      j.push(rows(sb.from('inv_item').select('*').order('name')).then(x=>IV.items=x));
      j.push(rows(sb.from('inv_alias').select('*').order('name')).then(x=>IV.alias=x));
      j.push(rows(sb.from('inv_supplier').select('*').order('name')).then(x=>IV.sup=x));
      j.push(rows(sb.from('inv_onhand').select('*')).then(x=>{IV.onh={};x.forEach(o=>IV.onh[o.item_id]=o)}));
      j.push(rows(sb.from('inv_replay_log').select('*').order('id',{ascending:false}).limit(1)).then(x=>{IV.log=x[0]||null;IV.unm=(IV.log&&IV.log.summary&&IV.log.summary.unmapped_names)||[]}));
      j.push(rows(sb.from('inv_correction').select('*').order('id',{ascending:false})).then(x=>IV.corr=x));
    }
    if(canCost()||['view'].includes(ROLE))j.push(rows(sb.from('inv_cost_entry').select('*').order('id',{ascending:false}).limit(100)).then(x=>IV.cost=x));
    if(['full','view','acct'].includes(ROLE))j.push(rows(sb.from('inv_audit').select('*').order('id',{ascending:false}).limit(25)).then(x=>IV.aud=x));
    await Promise.all(j);
  }catch(e){IV.err=msg(e)}
  IV.loaded=true;
}
async function loadCmp(){try{IV.rec=await rpc('inv_reconcile')}catch(e){IV.rec=null;IV.err=msg(e)}}
const refresh=async()=>{await load();if(IV.tab==='cmp')await loadCmp();schedRender()};
async function act(fn,ok){if(IV.busy)return;IV.busy=true;try{const r=await fn();if(ok)toast(ok);await refresh();return r}catch(e){toast(msg(e))}finally{IV.busy=false;schedRender()}}

/* ---------- pages ---------- */
function head(emb){
  const ts=myTabs();if(!ts.includes(IV.tab))IV.tab=ts[0];
  return (emb?'':'<h1>Inventory control</h1>')+`<div class="card" style="border-left:4px solid var(--ac,#2a6)"><b>Shadow mode.</b> <span class="mut">This is a second set of books for checking only. It changes nothing in your stock screens, the shop or the website.</span></div>`+
   `<div class="seg" style="flex-wrap:wrap">${ts.map(t=>`<button class="${IV.tab===t?'on':''}" onclick="ivxTab('${t}')">${TL[t]}</button>`).join('')}</div>`}
function page(emb){
  if(!myTabs().length)return '<p class="mut">Inventory control is not available for your role.</p>';
  if(!IV.loaded){if(!IV.loading){IV.loading=true;load().then(()=>{IV.loading=false;schedRender()})}return (emb?'':'<h1>Inventory control</h1>')+'<p class="mut">Loading…</p>'}
  let h=head(emb);
  if(IV.err)h+=`<div class="warn">${esc(IV.err)}${/not installed/.test(IV.err)?' Run inv-1-foundation.sql in the management Supabase project (see the install notes).':''}</div>`;
  if(/not installed/.test(IV.err))return h;
  const f={over,items,names,sup,cmp,cnt,cost}[IV.tab];
  try{h+=f()}catch(e){h+=`<div class="warn">Something went wrong building this page: ${esc(e.message||e)}</div>`}
  return h}

function over(){
  const s=(IV.log&&IV.log.summary)||null,lg=IV.log;
  let h='<h2>Replay</h2><div class="card">';
  if(!lg)h+='<div class="mut">The replay has not been run yet. It reads your existing records and builds the shadow ledger. It never changes them.</div>';
  else{
    const ig=s.ignored_releases_of_cancelled_orders||{};
    h+=`<div class="mut">Last run ${esc(dt(lg.at))} by ${esc(lg.by_who||'')}</div>
    <div class="row" style="display:block"><b>${s.ledger_rows_from_replay}</b> ledger lines built</div>
    <div class="row" style="display:block"><b>${IV.unm.length}</b> names are waiting for you to say which stock item they are <button onclick="ivxTab('names')">Open names</button></div>
    <div class="row" style="display:block"><b>${s.skipped_purchases_linked_to_requests}</b> purchases skipped because the receipt carries them (so nothing is counted twice)</div>
    <div class="row" style="display:block"><b>${ig.rows||0}</b> release lines from cancelled orders ignored (${n0(ig.qty)} units)</div>
    <div class="row" style="display:block"><b>${s.corrections_applied}</b> corrections applied${s.unreadable_rows?`, <b>${s.unreadable_rows}</b> unreadable rows`:''}</div>`;
    const su=s.suspicious_quantities_1000_or_more||[];
    if(su.length)h+=`<div class="warn" style="margin-top:8px"><b>Check these quantities.</b> They look too big to be real.${su.map((x,i)=>`<div class="row" style="display:block">${esc(x.name)} · ${esc(x.qty)} on ${esc(dd(x.date))} · <span class="mut">${esc(x.source_key)}</span> ${isP()?`<button onclick="ivxAddCorr(${i})">Correct it</button>`:''}</div>`).join('')}</div>`;
  }
  h+=isP()?'<div class="seg" style="margin-top:8px"><button class="on" onclick="ivxReplay()">Run replay now</button></div>':'<div class="mut" style="margin-top:6px">Only a partner can run the replay.</div>';
  h+='</div>';
  if(IV.aud.length)h+='<h2>Recent activity</h2><div class="card">'+IV.aud.slice(0,12).map(a=>`<div class="row" style="display:block"><b>${esc(a.action)}</b> ${esc((a.entity||'').replace('inv_',''))} <span class="mut">${esc(a.by_who||'')} · ${esc(dt(a.at))}</span></div>`).join('')+'</div>';
  return h}

function itemCard(it){
  const o=IV.onh[it.id]||{},na=IV.alias.filter(a=>a.item_id===it.id).length,idx=IV.items.indexOf(it);
  const tags=[it.size,it.flavour,it.category].filter(Boolean).map(x=>`<span class="bd">${esc(x)}</span>`).join(' ');
  return `<div class="card"><div class="row" style="border:0;padding:0"><b>${esc(it.name)}</b>${it.status==='retired'?'<span class="bd">retired</span>':''}</div>
   <div>${tags||'<span class="mut">no size, flavour or category yet</span>'}</div>
   <div class="mut">Pack: ${n0(it.pack_size)} per ${esc(it.pack_unit)} · ${na} name${na===1?'':'s'} mapped</div>
   <div>Shadow ledger on hand: <b>${o.onhand==null?'-':n0(o.onhand)}</b> <span class="mut">${o.count_date?'counted '+esc(dd(o.count_date)):'not counted yet'}</span></div>
   ${it.notes?`<div class="mut">${esc(it.notes)}</div>`:''}${isP()?`<div class="seg" style="margin-top:6px"><button onclick="ivxEditItem(${idx})">Edit</button></div>`:''}</div>`}
function listItems(){const q=IV.q.trim().toLowerCase();const L=IV.items.filter(i=>!q||[i.name,i.size,i.flavour,i.category].join(' ').toLowerCase().includes(q));
  return L.length?L.map(itemCard).join(''):'<p class="mut">No stock items match.</p>'}
function items(){
  return `<div class="seg"><input id="ivq" placeholder="Search stock items" value="${esc(IV.q)}" oninput="ivxSearch(this.value)" style="flex:1">${isP()?'<button class="on" onclick="ivxAddItem()">Add item</button>':''}</div>
   <p class="mut">Size, flavour and category live here, not in the name. Changing them never changes a website product.</p><div id="ivlist">${listItems()}</div>`}

function names(){
  let h='<h2>Waiting for a decision</h2>';
  if(!IV.log)h+='<p class="mut">Run the replay first (Overview tab). It lists every name used in your history that is not mapped yet.</p>';
  else if(!IV.unm.length)h+='<p class="mut">Every name in the history is mapped.</p>';
  else h+=IV.unm.map((u,i)=>`<div class="card"><b>${esc(u.name)}</b> <span class="mut">${u.rows} history line${u.rows===1?'':'s'}</span>${isP()?`<div class="seg" style="margin-top:6px"><button onclick="ivxNewFromName(${i})">New item with this name</button><button onclick="ivxMapName(${i})">Same as an existing item</button></div>`:''}</div>`).join('');
  h+='<h2>Mapped names</h2>';
  IV.items.forEach(it=>{const A=IV.alias.filter(a=>a.item_id===it.id);if(!A.length)return;
    h+=`<div class="card"><b>${esc(it.name)}</b><div>${A.map(a=>`<span class="bd">${esc(a.name)}${isP()?` <button onclick="ivxUnmap(${IV.alias.indexOf(a)})" aria-label="Remove this name" style="padding:0 6px;min-height:0">×</button>`:''}</span>`).join(' ')}</div></div>`});
  return h}

function sup(){
  return `<div class="seg">${isP()?'<button class="on" onclick="ivxAddSup()">Add supplier</button>':''}</div>`+
   (IV.sup.length?IV.sup.map((s,i)=>`<div class="card"><b>${esc(s.name)}</b>${s.active?'':'<span class="bd">inactive</span>'}
    <div class="mut">${s.other_spellings&&s.other_spellings.length?'Also written: '+esc(s.other_spellings.join(', '))+' · ':''}${s.phone?esc(s.phone)+' · ':''}Lead time: ${s.lead_days==null?'not given':n0(s.lead_days)+' days (your figure)'}</div>${s.note?`<div class="mut">${esc(s.note)}</div>`:''}
    ${isP()?`<div class="seg" style="margin-top:6px"><button onclick="ivxEditSup(${i})">Edit</button></div>`:''}</div>`).join(''):'<p class="mut">No suppliers yet.</p>')}

function cmp(){
  if(IV.rec===null){loadCmp().then(schedRender);return '<p class="mut">Comparing…</p>'}
  const R=IV.rec;if(!R.length)return '<p class="mut">No stock items yet.</p>';
  let h='<p class="mut">Ledger = the shadow ledger. Database = the figure the website order system uses today. A difference is not an error to fix here; it tells us where names or counts still disagree.</p>';
  h+=R.map(r=>{const d=r.in_database?n0(r.database)-n0(r.ledger):null;let note='';
    if(!r.in_database)note='Not in the database stock figure yet.';
    else if(d===0)note='Same.';
    else{note='Different.';
      if((r.aliases||[]).length>1)note+=' The database keeps the '+r.aliases.length+' spellings apart; the ledger adds them together.';
      if(r.cancelled_release_qty>0)note+=' '+n0(r.cancelled_release_qty)+' units were released on cancelled orders. The ledger ignores those; the database function does not check for cancellation.';
      if((r.aliases||[]).length<=1&&!(r.cancelled_release_qty>0))note+=' Usually a count or a purchase the database has not seen.'}
    return `<div class="card"><b>${esc(r.name)}</b><div class="row" style="border:0;padding:2px 0"><span>Ledger <b>${n0(r.ledger)}</b></span><span>Database <b>${r.in_database?n0(r.database):'-'}</b></span><span>Difference <b>${d==null?'-':n0(d)}</b></span></div><div class="mut">${esc(note)}</div></div>`}).join('');
  return h}

function cnt(){
  if(!canCount())return '<p class="mut">Only the storekeeper and partners can record a stocktake.</p>';
  const A=IV.items.filter(i=>i.status==='active');
  return `<p class="mut">Count what is on the shelf and type it in. Leave a line empty to skip it. Counts are saved with today's date.</p>
   ${A.map(i=>{const o=IV.onh[i.id]||{};return `<div class="card"><div class="row" style="border:0;padding:0"><b>${esc(i.name)}</b><span class="mut">${o.count_date?'last counted '+esc(dd(o.count_date)):'never counted'}</span></div>
     <input type="number" min="0" step="any" inputmode="decimal" data-iv="${i.id}" placeholder="Counted (${esc(i.pack_unit)})" style="width:100%"></div>`}).join('')||'<p class="mut">Add stock items first.</p>'}
   ${A.length?'<div class="seg"><button class="on" onclick="ivxSaveCount()">Save count</button></div>':''}`}

function cost(){
  let h='<h2>Transport, offloading and delivery costs</h2><p class="mut">Record these when you buy from a supplier or deliver to a customer. The accountant decides how they are treated in the books.</p>';
  if(canCost())h+='<div class="seg"><button class="on" onclick="ivxAddCost()">Add a cost</button></div>';
  h+=IV.cost.length?IV.cost.map(c=>`<div class="card"><div class="row" style="border:0;padding:0"><b>${ugx(c.amount)}</b><span class="bd">${esc(c.kind)}</span></div><div class="mut">${c.applies_to==='sale'?'Sale':'Purchase'} ${esc(c.ref)} · ${esc(dd(c.mv_date))} · ${esc(c.created_by||'')}${c.note?' · '+esc(c.note):''}</div></div>`).join(''):'<p class="mut">No costs recorded yet.</p>';
  if(['full','view','acct','stock','proc'].includes(ROLE)){
    h+='<h2>Corrections</h2><p class="mut">A correction changes a number only inside the shadow ledger. The original record is never edited. Records linked to a request or receipt must never be edited, so use a correction instead.</p>';
    if(isP())h+='<div class="seg"><button class="on" onclick="ivxAddCorr()">Add a correction</button></div>';
    h+=IV.corr.length?IV.corr.map(c=>`<div class="card"><b>${esc(c.source_key)}</b> <span class="bd">${c.field==='qty'?'quantity read as '+n0(c.value):'ignore this row'}</span><div class="mut">${esc(c.reason)} · ${esc(c.created_by||'')} · ${esc(dt(c.created_at))}</div>${isP()?`<div class="seg" style="margin-top:6px"><button onclick="ivxDelCorr(${c.id})">Remove</button></div>`:''}</div>`).join(''):'<p class="mut">No corrections.</p>'}
  return h}

/* ---------- buttons ---------- */
window.ivxTab=async t=>{IV.tab=t;if(t==='cmp')IV.rec=null;if(t!=='cmp'&&!IV.loaded)return;await refresh().catch(()=>{});schedRender()};
window.ivxSearch=v=>{IV.q=v;const e=document.getElementById('ivlist');if(e)e.innerHTML=listItems()};
window.ivxReplay=()=>act(async()=>{const r=await rpc('inv_replay');return r},'Replay finished');
const itemForm=it=>askForm(it?'Edit stock item':'New stock item',[{k:'name',l:'Name (the name staff will see)',v:it?it.name:''},{k:'size',l:'Size (for example 750ml)',v:it?it.size:''},{k:'flavour',l:'Flavour (for example Sweet, Dry)',v:it?it.flavour:''},{k:'category',l:'Category',v:it?it.category:''},{k:'pack_size',l:'Units in one pack (for example 24 in a box)',type:'number',v:it?it.pack_size:1},{k:'pack_unit',l:'Pack is called (unit, box, carton, crate)',v:it?it.pack_unit:'unit'},...(it?[{k:'status',l:'Status',opts:[['active','Active'],['retired','Retired (hidden from counts)']],sel:it.status}]:[]),{k:'notes',l:'Notes',v:it?it.notes:''}]);
const clean=v=>{const o={name:(v.name||'').trim(),size:(v.size||'').trim()||null,flavour:(v.flavour||'').trim()||null,category:(v.category||'').trim()||null,pack_size:+v.pack_size||0,pack_unit:(v.pack_unit||'').trim()||'unit',notes:(v.notes||'').trim()||null};if(v.status)o.status=v.status;return o};
window.ivxAddItem=async()=>{const v=await itemForm(null);if(!v)return;const o=clean(v);if(!o.name){toast('Give the item a name');return}if(!(o.pack_size>0)){toast('Pack size must be above zero');return}
  act(async()=>{const r=await sb.from('inv_item').insert(o).select();if(r.error)throw r.error;const id=r.data&&r.data[0]&&r.data[0].id;
    if(id&&!IV.alias.some(a=>a.name===o.name)){const a=await sb.from('inv_alias').insert({name:o.name,item_id:id});if(a.error)throw a.error}},'Item added')};
window.ivxEditItem=async i=>{const it=IV.items[i];const v=await itemForm(it);if(!v)return;const o=clean(v);if(!o.name){toast('Give the item a name');return}if(!(o.pack_size>0)){toast('Pack size must be above zero');return}
  act(async()=>{const r=await sb.from('inv_item').update(o).eq('id',it.id);if(r.error)throw r.error},'Saved')};
window.ivxNewFromName=async i=>{const u=IV.unm[i];if(!await askYes('Create a new stock item called "'+u.name+'" and map this name to it?'))return;
  act(async()=>{let id=(IV.items.find(x=>x.name.toLowerCase()===u.name.toLowerCase())||{}).id;if(!id){const r=await sb.from('inv_item').insert({name:u.name}).select();if(r.error)throw r.error;id=r.data[0].id}
    const a=await sb.from('inv_alias').insert({name:u.name,item_id:id});if(a.error)throw a.error},'Mapped. Run the replay again to see it in the ledger.')};
window.ivxMapName=async i=>{const u=IV.unm[i];if(!IV.items.length){toast('Add a stock item first');return}
  const v=await askForm('Which stock item is "'+u.name+'"?',[{k:'item',l:'Stock item',opts:IV.items.map(x=>[x.id,x.name])}]);if(!v)return;
  act(async()=>{const a=await sb.from('inv_alias').insert({name:u.name,item_id:v.item});if(a.error)throw a.error},'Mapped. Run the replay again to see it in the ledger.')};
window.ivxUnmap=async j=>{const a=IV.alias[j];if(!await askYes('Remove the name "'+a.name+'" from this item? Its history will show as unmapped after the next replay.'))return;
  act(async()=>{const r=await sb.from('inv_alias').delete().eq('name',a.name);if(r.error)throw r.error},'Name removed')};
const supForm=s=>askForm(s?'Edit supplier':'New supplier',[{k:'name',l:'Supplier name',v:s?s.name:''},{k:'other',l:'Other spellings (separate with commas)',v:s?(s.other_spellings||[]).join(', '):''},{k:'phone',l:'Phone (optional)',v:s?s.phone:''},{k:'lead',l:'Usual lead time in days (your figure)',type:'number',v:s&&s.lead_days!=null?s.lead_days:''},{k:'note',l:'Note',v:s?s.note:''},...(s?[{k:'active',l:'Status',opts:[['1','Active'],['0','Inactive']],sel:s.active?'1':'0'}]:[])]);
const supClean=v=>({name:(v.name||'').trim(),other_spellings:(v.other||'').split(',').map(x=>x.trim()).filter(Boolean),phone:(v.phone||'').trim()||null,lead_days:v.lead===''||v.lead==null?null:+v.lead,note:(v.note||'').trim()||null});
window.ivxAddSup=async()=>{const v=await supForm(null);if(!v)return;const o=supClean(v);if(!o.name){toast('Give the supplier a name');return}act(async()=>{const r=await sb.from('inv_supplier').insert(o);if(r.error)throw r.error},'Supplier added')};
window.ivxEditSup=async i=>{const s=IV.sup[i],v=await supForm(s);if(!v)return;const o=supClean(v);if(!o.name){toast('Give the supplier a name');return}if(v.active!=null)o.active=v.active==='1';act(async()=>{const r=await sb.from('inv_supplier').update(o).eq('id',s.id);if(r.error)throw r.error},'Saved')};
window.ivxSaveCount=async()=>{const L=[];document.querySelectorAll('input[data-iv]').forEach(e=>{if(e.value!==''){const q=+e.value;if(isFinite(q)&&q>=0)L.push({item_id:e.dataset.iv,qty:q})}});
  if(!L.length){toast('Type at least one counted quantity');return}if(!await askYes('Save '+L.length+' count'+(L.length===1?'':'s')+' dated today?'))return;
  act(async()=>{const r=await rpc('inv_record_count',{p_counts:L,p_note:'stocktake'});if(r&&r.ok===false)throw new Error(r.message||'Not saved')},'Count saved')};
window.ivxAddCost=async()=>{const v=await askForm('Add a cost',[{k:'applies',l:'This cost belongs to a',opts:[['purchase','Purchase from a supplier'],['sale','Sale or delivery to a customer']]},{k:'ref',l:'Purchase request, receipt or order number'},{k:'kind',l:'Kind of cost',opts:[['transport','Transport'],['offloading','Offloading'],['delivery','Delivery'],['other','Other']]},{k:'amount',l:'Amount (UGX)',type:'number'},{k:'note',l:'Note (optional)'}]);if(!v)return;
  const amt=+v.amount;if(!(v.ref||'').trim()||!isFinite(amt)||amt<0||v.amount===''){toast('Give the reference and an amount of zero or more');return}
  act(async()=>{const r=await sb.from('inv_cost_entry').insert({applies_to:v.applies,ref:v.ref.trim(),kind:v.kind,amount:amt,note:(v.note||'').trim()||null});if(r.error)throw r.error},'Cost saved')};
window.ivxAddCorr=async i=>{const su=((IV.log&&IV.log.summary&&IV.log.summary.suspicious_quantities_1000_or_more)||[])[i];
  const v=await askForm('Add a correction',[{k:'key',l:'Which record (for example tx:1796123)',v:su?su.source_key:''},{k:'field',l:'What to do',opts:[['qty','Read a different quantity'],['ignore','Ignore this row']]},{k:'value',l:'Correct quantity (only for "different quantity")',type:'number'},{k:'reason',l:'Reason (at least 5 characters)'}]);if(!v)return;
  if(!(v.key||'').trim()){toast('Say which record');return}if((v.reason||'').trim().length<5){toast('Give a reason of at least 5 characters');return}
  if(v.field==='qty'&&(v.value===''||!(+v.value>=0))){toast('Give the correct quantity');return}
  act(async()=>{const r=await sb.from('inv_correction').insert({source_key:v.key.trim(),field:v.field,value:v.field==='qty'?+v.value:null,reason:v.reason.trim()});if(r.error)throw r.error},'Correction saved. Run the replay to apply it.')};
window.ivxDelCorr=async id=>{if(!await askYes('Remove this correction? The next replay will use the original number again.'))return;act(async()=>{const r=await sb.from('inv_correction').delete().eq('id',id);if(r.error)throw r.error},'Removed')};

window.IVX={page,count:()=>0};
})();
