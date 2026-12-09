/* Partners' Books - Customer requests (Release A). Loaded on demand. All writes go through database functions that
   re-check the signed-in role; hiding a button here is only a convenience. Functions starting cxv* only look; cxw* change data. */
(function(){
'use strict';
var W='256'; var CX={tab:'enq',filter:'OPEN',enq:[],req:[],cfg:[],sel:null,selKind:null,detail:null,busy:false,loaded:false,err:'',q:null,draft:null};
var ENQ_ST=['NEW','REVIEWING','QUOTED','ACCEPTED','DECLINED','COMPLETED'],REQ_ST=['NEW','SOURCING','AVAILABLE','UNAVAILABLE','CLOSED'];
var can=function(){return ROLE==='full'||ROLE==='shop'};
var canReq=function(){return ROLE==='full'||ROLE==='shop'||ROLE==='proc'};
var canSeeEnq=function(){return ['full','view','acct','shop'].indexOf(ROLE)>=0};
var ugx=function(n){return 'UGX '+Math.round(+n||0).toLocaleString('en-US')};
var dt=function(d){if(!d)return '';try{return new Date(d).toLocaleString('en-GB',{timeZone:'Africa/Kampala',day:'numeric',month:'short',year:'2-digit',hour:'2-digit',minute:'2-digit'})}catch(e){return ''}};
var pill=function(s){return '<span class="bd">'+esc(s)+'</span>'};
function waLink(phone,text){var p=String(phone||'').replace(/\D/g,'');return 'https://wa.me/'+p+'?text='+encodeURIComponent(text)}
function site(){return (window.CX_SHOP_URL||'https://8ys9gd2kn8-ux.github.io/dk-liquor/')}
async function rpc(fn,a){var r=await sb.rpc(fn,a||{});if(r.error)throw r.error;var d=r.data;if(d&&d.ok===false)throw new Error(d.message||d.error||'Not allowed');return d}
async function load(){
  CX.err='';
  try{
    var jobs=[];
    if(canSeeEnq())jobs.push(sb.from('cx_event_enquiries').select('*').order('created_at',{ascending:false}).limit(300).then(function(r){if(r.error)throw r.error;CX.enq=r.data||[]}));
    if(canReq()||canSeeEnq())jobs.push(rpc('cx_request_rows').then(function(r){CX.req=r||[]}));
    if(ROLE==='full'||ROLE==='view'||ROLE==='acct')jobs.push(sb.from('cx_settings').select('*').then(function(r){if(!r.error)CX.cfg=r.data||[]}));
    await Promise.all(jobs);CX.loaded=true;
  }catch(e){CX.err=String((e&&e.message)||e);CX.loaded=true}
}
async function loadDetail(){
  var id=CX.sel,k=CX.selKind;if(!id){CX.detail=null;return}
  var d={};
  try{
    var t=await sb.from('cx_status_history').select('*').eq('entity_id',id).order('at');d.hist=(t.data||[]);
    if(canSeeEnq()||ROLE==='proc'){var n=await sb.from('cx_staff_notes').select('*').eq('entity_id',id).order('at');d.notes=n.data||[]}
    if(k==='enq'){var q=await sb.from('cx_quotations').select('*').eq('enquiry_id',id).order('version',{ascending:false});d.quotes=q.data||[];
      var ids=d.quotes.map(function(x){return x.id});d.lines={};if(ids.length){var l=await sb.from('cx_quotation_lines').select('*').in('quotation_id',ids).order('line_no');(l.data||[]).forEach(function(x){(d.lines[x.quotation_id]=d.lines[x.quotation_id]||[]).push(x)})}}
    if(canSeeEnq()){try{d.tokens=await rpc('cx_token_list',{p_subject:id})}catch(e){d.tokens=[]}
      var rec=(k==='enq'?CX.enq:CX.req).find(function(x){return x.id===id});if(rec){try{d.timeline=await rpc('cx_timeline',{p_phone:rec.phone})}catch(e){d.timeline=[]}}}
  }catch(e){d.err=String((e&&e.message)||e)}
  CX.detail=d;
}
function refresh(){return load().then(loadDetail).then(function(){schedRender()})}
async function act(fn,args,ok){if(CX.busy)return;CX.busy=true;try{var d=await rpc(fn,args);if(ok)toast(ok);await load();await loadDetail();return d}catch(e){toast(String((e&&e.message)||e).slice(0,200))}finally{CX.busy=false;schedRender()}}

/* ---------- lists ---------- */
function openEnq(e){return e.status==='NEW'||e.status==='REVIEWING'||e.status==='QUOTED'||e.status==='ACCEPTED'}
function listEnq(){
  var rows=CX.enq.filter(function(e){return CX.filter==='ALL'?true:CX.filter==='OPEN'?openEnq(e):e.status===CX.filter});
  var fl=['OPEN','ALL'].concat(ENQ_ST);
  return '<div class="seg" style="flex-wrap:wrap">'+fl.map(function(x){return '<button class="'+(CX.filter===x?'on':'')+'" onclick="cxvFilter(\''+x+'\')">'+(x==='OPEN'?'Open':x==='ALL'?'All':x.charAt(0)+x.slice(1).toLowerCase())+'</button>'}).join('')+'</div>'+
  (rows.length?rows.map(function(e){return '<div class="card" onclick="cxvOpen(\'enq\',\''+e.id+'\')" style="cursor:pointer"><div class="row" style="border:0;padding:0"><b>'+esc(e.ref)+(e.is_test?' (test)':'')+' · '+esc(e.customer_name)+'</b>'+pill(e.status)+'</div><div class="mut">'+esc(e.kind)+(e.event_date?' · '+esc(e.event_date):'')+' · '+esc(e.region)+' · received '+esc(dt(e.created_at))+(e.assigned_to?' · '+esc(e.assigned_to):'')+'</div></div>'}).join(''):'<p class="mut">No enquiries here.</p>');
}
function listReq(){
  var rows=CX.req.filter(function(e){return CX.filter==='ALL'?true:CX.filter==='OPEN'?e.status!=='CLOSED'&&e.status!=='UNAVAILABLE':e.status===CX.filter});
  var fl=['OPEN','ALL'].concat(REQ_ST);
  return '<div class="seg" style="flex-wrap:wrap">'+fl.map(function(x){return '<button class="'+(CX.filter===x?'on':'')+'" onclick="cxvFilter(\''+x+'\')">'+(x==='OPEN'?'Open':x==='ALL'?'All':x.charAt(0)+x.slice(1).toLowerCase())+'</button>'}).join('')+'</div>'+
  (rows.length?rows.map(function(e){return '<div class="card" onclick="cxvOpen(\'req\',\''+e.id+'\')" style="cursor:pointer"><div class="row" style="border:0;padding:0"><b>'+esc(e.ref)+' · '+esc(e.product_name)+' × '+esc(e.qty)+'</b>'+pill(e.status)+'</div><div class="mut">'+esc(e.customer_name)+' · '+esc(e.phone)+' · '+esc(dt(e.created_at))+'</div></div>'}).join(''):'<p class="mut">No product requests here.</p>');
}

/* ---------- detail ---------- */
function notesBlock(d,id,kind){
  return '<h2>Staff notes <span class="mut" style="font-weight:400">(never shown to customers)</span></h2><div class="card">'+((d.notes||[]).length?d.notes.map(function(n){return '<div class="row" style="display:block"><div>'+esc(n.text)+'</div><div class="mut">'+esc(n.by_email)+' · '+esc(dt(n.at))+'</div></div>'}).join(''):'<div class="mut">No notes yet.</div>')+(canReq()?'<button style="margin-top:8px" onclick="cxwNote(\''+kind+'\',\''+id+'\')">Add note</button>':'')+'</div>';
}
function histBlock(d){return '<h2>Status history</h2><div class="card">'+((d.hist||[]).map(function(h){return '<div class="row" style="display:block"><b>'+esc(h.from_status?h.from_status+' → ':'')+esc(h.to_status)+'</b> <span class="mut">'+esc(dt(h.at))+' · '+esc(h.actor)+(h.customer_visible?' · customer sees: ':' · staff only: ')+'</span><div>'+esc(h.note||'')+'</div></div>'}).join('')||'<div class="mut">None.</div>')+'</div>'}
function timelineBlock(d){var t=d.timeline||[];if(!t.length)return '';return '<h2>Customer activity (this phone number)</h2><div class="card">'+t.slice(0,25).map(function(x){return '<div class="row" style="display:block"><b>'+esc(x.kind)+' '+esc(x.ref||'')+'</b> '+pill(x.status||'')+(x.total?' <span class="mut">'+ugx(x.total)+'</span>':'')+'<div class="mut">'+esc(dt(x.at))+(x.text?' · '+esc(x.text):'')+'</div></div>'}).join('')+'</div>'}
function linksBlock(d,kind,id,rec,what){
  if(!(ROLE==='full'||ROLE==='shop'))return '';
  var toks=(d.tokens||[]).map(function(t){return '<div class="mut">'+esc(t.purpose)+' link · made '+esc(dt(t.created_at))+' · expires '+esc(dt(t.expires_at))+(t.revoked_at?' · revoked':'')+(t.use_count?' · opened '+t.use_count+'×':'')+'</div>'}).join('');
  return '<h2>Private link for the customer</h2><div class="card"><div class="mut">The link opens only this '+what+' and cannot be guessed. For safety the full link is shown just once, when you make it.</div>'+toks+
   '<div class="seg" style="margin-top:8px"><button onclick="cxwLink(\''+kind+'\',\''+id+'\')">Make link and message</button><button onclick="cxwRevoke(\''+id+'\')">Revoke all links</button></div></div>';
}
function detailEnq(){
  var e=CX.enq.find(function(x){return x.id===CX.sel}),d=CX.detail||{};if(!e)return '<p class="mut">Not found.</p>';
  var quotes=d.quotes||[],open=quotes.find(function(q){return q.status==='issued'}),h='';
  h+='<button onclick="cxvBack()">‹ All enquiries</button><h1>'+esc(e.ref)+' '+pill(e.status)+'</h1><div class="card">'+
   '<div><b>'+esc(e.customer_name)+'</b> · <a href="tel:+'+esc(e.phone)+'">+'+esc(e.phone)+'</a>'+(e.email?' · '+esc(e.email):'')+'</div>'+
   '<div class="mut">'+esc(e.kind)+(e.event_date?' · event '+esc(e.event_date):'')+(e.guests?' · '+esc(e.guests)+' guests':'')+' · '+esc(e.region)+', '+esc(e.location)+'</div>'+
   '<p style="white-space:pre-wrap">'+esc(e.requirements)+'</p>'+(e.budget_ugx?'<div class="mut">Customer budget: '+ugx(e.budget_ugx)+'</div>':'')+(e.notes?'<div class="mut">Customer note: '+esc(e.notes)+'</div>':'')+
   '<div class="mut">Assigned to: '+esc(e.assigned_to||'nobody')+(e.order_id?' · order created':'')+'</div></div>';
  if(d.err)h+='<div class="warn">'+esc(d.err)+'</div>';
  if(can()){
    h+='<div class="seg" style="flex-wrap:wrap">';
    if(e.status==='NEW')h+='<button onclick="cxwStatus(\''+e.id+'\',\'REVIEWING\')">Start reviewing</button>';
    if(e.status==='QUOTED')h+='<button onclick="cxwStatus(\''+e.id+'\',\'REVIEWING\')">Re-open (withdraws quotation)</button>';
    if(e.status==='NEW'||e.status==='REVIEWING'||e.status==='QUOTED')h+='<button onclick="cxwStatus(\''+e.id+'\',\'DECLINED\')">Decline enquiry</button>';
    if(e.status==='ACCEPTED')h+='<button onclick="cxwStatus(\''+e.id+'\',\'COMPLETED\')">Mark completed</button>';
    h+='<button onclick="cxwAssign(\''+e.id+'\')">Assign</button></div>';
  }
  h+='<h2>Quotation</h2>';
  if(CX.draft&&CX.draft.eid===e.id)h+=draftEditor(e);
  else{
    if(!quotes.length)h+='<div class="card"><div class="mut">No quotation yet.</div></div>';
    quotes.forEach(function(q){var L=(d.lines||{})[q.id]||[];
      h+='<div class="card"><div class="row" style="border:0;padding:0"><b>Version '+q.version+'</b>'+pill(q.status)+'</div><div class="scroll"><table style="width:100%;border-collapse:collapse;font-size:13px"><tr><th align="left">Item</th><th align="right">Qty</th><th align="right">Price</th><th align="right">Total</th></tr>'+L.map(function(l){return '<tr><td>'+esc(l.description)+(l.prod_id?' <span class="mut">(catalogue)</span>':'')+'</td><td class="num">'+esc(l.qty)+'</td><td class="num">'+ugx(l.unit_price)+'</td><td class="num">'+ugx(l.line_total)+'</td></tr>'}).join('')+'<tr><td colspan="3"><b>Total</b></td><td class="num"><b>'+ugx(q.total)+'</b></td></tr></table></div>'+
       '<div class="mut">'+(q.valid_until?'Valid until '+esc(q.valid_until)+' · ':'')+(q.issued_at?'Issued '+esc(dt(q.issued_at))+' by '+esc(q.issued_by||''):'Draft')+(q.accepted_at?' · accepted '+esc(dt(q.accepted_at))+' ('+esc(q.accepted_via||'')+')':'')+'</div>'+(q.terms?'<div class="mut">Terms: '+esc(q.terms)+'</div>':'')+
       (can()&&q.status==='draft'?'<div class="seg" style="margin-top:8px"><button onclick="cxwEdit(\''+e.id+'\')">Edit draft</button><button class="on" onclick="cxwIssue(\''+q.id+'\')">Issue to customer</button></div>':'')+
       (can()&&q.status==='issued'?'<div class="seg" style="margin-top:8px"><button onclick="cxwWithdraw(\''+q.id+'\')">Withdraw</button><button onclick="cxwRecord(\''+q.id+'\')">Record acceptance (phone/WhatsApp)</button></div>':'')+'</div>'});
    if(can()&&(e.status==='REVIEWING'||e.status==='NEW')&&!quotes.some(function(q){return q.status==='draft'}))h+='<button class="p" onclick="cxwEdit(\''+e.id+'\',true)">'+(quotes.length?'Prepare a new quotation version':'Prepare quotation')+'</button>';
  }
  h+=linksBlock(d,'enquiry',e.id,e,'enquiry and quotation');
  h+=notesBlock(d,e.id,'enquiry')+histBlock(d)+timelineBlock(d);
  return h;
}
function draftEditor(e){
  var dr=CX.draft;
  return '<div class="card"><div class="mut">Prices you type here are saved by the database, which works out every line total and the grand total itself. Once issued, a quotation can never be edited; you prepare a new version instead.</div><div class="scroll"><table style="width:100%;border-collapse:collapse"><tr><th align="left">Item</th><th>Qty</th><th>Price</th><th></th></tr>'+
   dr.lines.map(function(l,i){return '<tr><td><input value="'+esc(l.description)+'" oninput="cxvLine('+i+',\'description\',this.value)" placeholder="Description"></td><td style="width:70px"><input type="number" inputmode="numeric" value="'+esc(l.qty)+'" oninput="cxvLine('+i+',\'qty\',this.value)"></td><td style="width:110px"><input type="number" inputmode="numeric" value="'+esc(l.unit_price)+'" oninput="cxvLine('+i+',\'unit_price\',this.value)"></td><td><button onclick="cxvDel('+i+')">✕</button></td></tr>'}).join('')+'</table></div>'+
   '<button style="margin-top:8px" onclick="cxvAdd()">+ Add line</button><button style="margin-top:8px" onclick="cxvAddProd()">+ Add catalogue product</button>'+
   '<label>Valid until</label><input type="date" value="'+esc(dr.valid||'')+'" oninput="S_cx.draft.valid=this.value"><label>Terms shown to the customer</label><input value="'+esc(dr.terms||'')+'" oninput="S_cx.draft.terms=this.value">'+
   '<div class="mut" style="margin-top:6px">Estimated total (the database confirms it on save): <b id="cxsum">'+ugx(dr.lines.reduce(function(s,l){return s+(+l.qty||0)*(+l.unit_price||0)},0))+'</b></div>'+
   '<div class="seg" style="margin-top:10px"><button onclick="cxvCancelEdit()">Close</button><button class="on" onclick="cxwSaveDraft()">Save draft</button></div></div>';
}
function detailReq(){
  var r=CX.req.find(function(x){return x.id===CX.sel}),d=CX.detail||{};if(!r)return '<p class="mut">Not found.</p>';
  var h='<button onclick="cxvBack()">‹ All requests</button><h1>'+esc(r.ref)+' '+pill(r.status)+'</h1><div class="card"><b>'+esc(r.product_name)+' × '+esc(r.qty)+'</b>'+(r.budget_ugx?'<div class="mut">Budget per item: '+ugx(r.budget_ugx)+'</div>':'')+
   (ROLE!=='proc'?'<div class="mut">'+esc(r.customer_name)+' · +'+esc(r.phone)+'</div>':'<div class="mut">'+esc(r.customer_name)+'</div>')+(r.notes?'<div class="mut">Customer note: '+esc(r.notes)+'</div>':'')+(r.shortlist_ref?'<div class="mut">Linked to shortlist: '+esc(r.shortlist_ref)+'</div>':'')+'</div>';
  if(canReq()&&r.status!=='CLOSED'){
    var nxt={NEW:['SOURCING','AVAILABLE','UNAVAILABLE'],SOURCING:['AVAILABLE','UNAVAILABLE'],AVAILABLE:['SOURCING','UNAVAILABLE'],UNAVAILABLE:['SOURCING','AVAILABLE']}[r.status]||[];
    if(ROLE!=='proc')nxt=nxt.concat(['CLOSED']);
    h+='<div class="seg" style="flex-wrap:wrap">'+nxt.map(function(s){return '<button onclick="cxwReqStatus(\''+r.id+'\',\''+s+'\')">'+({SOURCING:'Start sourcing',AVAILABLE:'We can get it',UNAVAILABLE:'Cannot get it',CLOSED:'Close request'}[s])+'</button>'}).join('')+'<button onclick="cxwShortlist(\''+r.id+'\')">Link shortlist item</button></div>';
  }
  h+=linksBlock(d,'request',r.id,r,'request');
  h+=notesBlock(d,r.id,'request')+histBlock(d)+(ROLE==='proc'?'':timelineBlock(d));
  return h;
}
function settingsPage(){
  var g=function(k){var x=CX.cfg.find(function(c){return c.key===k});return x?x.value:''};
  var flag=function(k,l,desc){return '<div class="row"><span><b>'+l+'</b><div class="mut">'+desc+'</div></span>'+(ROLE==='full'?'<button class="'+(g(k)==='1'?'on':'')+'" onclick="cxwFlag(\''+k+'\','+(g(k)==='1'?'false':'true')+')">'+(g(k)==='1'?'ON · turn off':'OFF · turn on')+'</button>':pill(g(k)==='1'?'ON':'OFF'))+'</div>'};
  var num=function(k,l){return '<div class="row"><span>'+l+'</span>'+(ROLE==='full'?'<button onclick="cxwNum(\''+k+'\',\''+l+'\')">'+esc(g(k))+' · change</button>':'<b>'+esc(g(k))+'</b>')+'</div>'};
  return '<div class="card"><h3 style="margin-top:0">Customer features</h3><div class="mut">Everything starts OFF. Customers see nothing until you switch a feature on. Turning one off hides it at once and keeps all saved data.</div>'+
    flag('f_enquiries','Event and bulk enquiries','Customers can send enquiries and accept quotations online.')+flag('f_requests','Product requests','Customers can ask for a product you do not list.')+flag('f_tracking','Private order links','Customers can open a private link to follow or cancel an order.')+'</div>'+
    '<div class="card"><h3 style="margin-top:0">Limits</h3>'+num('tok_track_days','Order link days')+num('tok_enquiry_days','Enquiry link days')+num('tok_request_days','Request link days')+num('quote_valid_days','Quotation valid days')+num('quote_grace_days','Grace days after expiry')+num('rl_fail_max','Wrong attempts before pause')+num('rl_fail_window_min','Pause window (minutes)')+num('rl_new_per_phone_day','New requests per phone per day')+num('rl_new_global_hour','New requests per hour (all)')+'</div>';
}
var bP=null;
function bTab(){
  if(!window.CXSB){if(!bP)bP=lib('cx-staff-b.js?v=1').then(function(){schedRender()}).catch(function(){bP=null;CX.bErr='Release B screens could not be loaded (cx-staff-b.js must be uploaded next to index.html).';schedRender()});return CX.bErr?'<div class="warn">'+esc(CX.bErr)+'</div>':'<p class="mut">Loading…</p>'}
  try{return CXSB.page(CX.tab)}catch(e){return '<div class="warn">Something went wrong building this page: '+esc(String(e.message||e))+'</div>'}}
function page(){
  if(!(canSeeEnq()||ROLE==='proc'))return '<p class="mut">Customer requests are not available for your role.</p>';
  if(!CX.loaded){load().then(loadDetail).then(function(){schedRender()});return '<h1>Customer requests</h1><p class="mut">Loading…</p>'}
  if(CX.err&&/cx_|relation|schema|does not exist|permission/i.test(CX.err))return '<h1>Customer requests</h1><div class="warn">The customer requests database part is not installed yet or could not be read: '+esc(CX.err)+'</div>';
  if(CX.sel)return CX.selKind==='enq'?detailEnq():detailReq();
  var tabs=[];if(canSeeEnq())tabs.push(['enq','Enquiries ('+CX.enq.filter(openEnq).length+')']);tabs.push(['req','Product requests ('+CX.req.filter(function(x){return x.status!=='CLOSED'&&x.status!=='UNAVAILABLE'}).length+')']);if(canSeeEnq()){var rc=window.CXSB?CXSB.count():0;tabs.push(['rev','Reviews'+(rc?' ('+rc+')':'')]);tabs.push(['quiz','Quiz']);tabs.push(['pkg','Packages']);tabs.push(['bset','Release B settings'])}
  if(ROLE==='full'||ROLE==='view'||ROLE==='acct')tabs.push(['set','Settings']);
  if(!canSeeEnq()&&CX.tab==='enq')CX.tab='req';
  return '<h1>Customer requests</h1><div class="seg" style="flex-wrap:wrap">'+tabs.map(function(t){return '<button class="'+(CX.tab===t[0]?'on':'')+'" onclick="cxvTab(\''+t[0]+'\')">'+t[1]+'</button>'}).join('')+'</div>'+(CX.err?'<div class="warn">'+esc(CX.err)+'</div>':'')+
    (CX.tab==='enq'?listEnq():CX.tab==='req'?listReq():CX.tab==='set'?settingsPage():bTab())+'<div class="mut" style="margin-top:10px"><button onclick="cxvReload()">Refresh</button></div>';
}

function pickOne(t,o){return new Promise(function(r){var d=document.createElement('div');d.className='ov';d.innerHTML='<div class="mod"><h3 style="margin-top:0">'+esc(t)+'</h3><select id="cxms">'+o.map(function(x){return '<option>'+esc(x)+'</option>'}).join('')+'</select><div class="seg" style="margin-top:12px"><button id="cxmc">Cancel</button><button class="on" id="cxmk">Add</button></div></div>';document.body.appendChild(d);d.querySelector('#cxmc').onclick=function(){d.remove();r(null)};d.querySelector('#cxmk').onclick=function(){var v=d.querySelector('#cxms').value;d.remove();r(v)}})}
/* ---------- viewing actions (allowed for everyone who can see this page) ---------- */
window.S_cx=CX;
window.cxvTab=function(t){CX.tab=t;CX.filter='OPEN';CX.sel=null;schedRender()};
window.cxvFilter=function(x){CX.filter=x;schedRender()};
window.cxvOpen=function(k,id){CX.sel=id;CX.selKind=k;CX.detail=null;CX.draft=null;loadDetail().then(function(){schedRender()});schedRender()};
window.cxvBack=function(){CX.sel=null;CX.detail=null;CX.draft=null;schedRender()};
window.cxvReload=function(){refresh()};
window.cxvLine=function(i,k,v){CX.draft.lines[i][k]=v;var el=document.getElementById('cxsum');if(el)el.textContent=ugx(CX.draft.lines.reduce(function(s,l){return s+(+l.qty||0)*(+l.unit_price||0)},0))};
window.cxvAdd=function(){CX.draft.lines.push({description:'',qty:1,unit_price:''});schedRender()};
window.cxvDel=function(i){CX.draft.lines.splice(i,1);if(!CX.draft.lines.length)CX.draft.lines.push({description:'',qty:1,unit_price:''});schedRender()};
window.cxvCancelEdit=function(){CX.draft=null;schedRender()};
window.cxvAddProd=async function(){
  var P=[];try{P=prodList()}catch(e){}if(!P.length){toast('Product list is empty');return}
  var n=await pickOne('Choose a catalogue product',P.map(function(p){return p.name}));if(!n)return;var p=P.find(function(x){return x.name===n});if(!p)return;
  CX.draft.lines.push({description:p.name,qty:1,unit_price:+p.price||'',prod_id:String(p.id)});schedRender()};

/* ---------- changing actions (database re-checks role) ---------- */
window.cxwNote=async function(kind,id){var t=await askText('Staff note (customers never see this)','');if(!t||!t.trim())return;await act('cx_note_add',{p_entity:kind,p_id:id,p_text:t.trim()},'Note added')};
window.cxwStatus=async function(id,st){var msg=null;if(st==='DECLINED'){msg=await askText('Message to the customer (optional)','');if(msg===null)return}else if(st==='REVIEWING'){msg=null}
  if(st==='DECLINED'&&!await askYes('Decline this enquiry? The customer will see that you cannot take it on.'))return;
  if(st==='REVIEWING'&&CX.detail&&(CX.detail.quotes||[]).some(function(q){return q.status==='issued'})&&!await askYes('Re-opening withdraws the quotation the customer can currently see. Continue?'))return;
  await act('cx_enquiry_set_status',{p_id:id,p_status:st,p_message:msg||null},'Updated')};
window.cxwAssign=async function(id){var e=await askText('Assign to (staff email)','');if(!e)return;await act('cx_enquiry_assign',{p_id:id,p_email:e.trim()},'Assigned')};
window.cxwEdit=function(eid,isNew){var q=((CX.detail||{}).quotes||[]).find(function(x){return x.status==='draft'});var L=q?((CX.detail.lines||{})[q.id]||[]).map(function(l){return {description:l.description,qty:l.qty,unit_price:l.unit_price,prod_id:l.prod_id}}):[{description:'',qty:1,unit_price:''}];
  var v=new Date(Date.now()+7*864e5+3*36e5).toISOString().slice(0,10);CX.draft={eid:eid,lines:L,valid:q&&q.valid_until||v,terms:q&&q.terms||''};schedRender()};
window.cxwSaveDraft=async function(){var dr=CX.draft;var lines=dr.lines.filter(function(l){return String(l.description).trim()||l.unit_price!==''}).map(function(l){return {description:String(l.description).trim(),qty:+l.qty,unit_price:+l.unit_price,prod_id:l.prod_id||null}});
  if(!lines.length){toast('Add at least one line');return}
  var d=await act('cx_quote_save_draft',{p_enquiry:dr.eid,p_lines:lines,p_valid:dr.valid||null,p_terms:dr.terms||null},'Draft saved');if(d){CX.draft=null;schedRender()}};
window.cxwIssue=async function(q){if(!await askYes('Issue this quotation to the customer? After issuing, its amounts can never be changed.'))return;await act('cx_quote_issue',{p_quote:q},'Quotation issued')};
window.cxwWithdraw=async function(q){var r=await askText('Why withdraw this quotation?','');if(!r)return;await act('cx_quote_withdraw',{p_quote:q,p_reason:r},'Withdrawn')};
window.cxwRecord=async function(q){var n=await askText('How did the customer accept? (who, when, how - at least 5 characters)','');if(!n||n.trim().length<5)return;if(!await askYes('Create the web order from this quotation now?'))return;await act('cx_quote_record_acceptance',{p_quote:q,p_note:n.trim()},'Acceptance recorded; order created')};
window.cxwReqStatus=async function(id,st){var msg=null;if(st==='AVAILABLE'||st==='UNAVAILABLE'){msg=await askText('Message to the customer (optional, do not mention suppliers or costs)','');if(msg===null)return}
  await act('cx_request_set_status',{p_id:id,p_status:st,p_message:msg||null},'Updated')};
window.cxwShortlist=async function(id){var r=await askText('Shortlist or product reference','');if(r===null)return;await act('cx_request_link_shortlist',{p_id:id,p_ref:r},'Linked')};
window.cxwRevoke=async function(id){if(!await askYes('Revoke every private link for this record? The customer will need a new link.'))return;await act('cx_token_revoke_all',{p_subject:id},'Links revoked')};
window.cxwLink=async function(kind,id){
  var d=await act('cx_token_link',{p_kind:kind,p_subject:id});if(!d||!d.token)return;
  var rec=(kind==='enquiry'?CX.enq:CX.req).find(function(x){return x.id===id}),code=kind==='enquiry'?'e':'r',url=site()+'#'+code+'='+d.token;
  var tpl=kind==='enquiry'?'enquiry_link':'request_link',body='Hello '+rec.customer_name+', this is D&K Beverages. You can see the progress of '+(kind==='enquiry'?'your enquiry '+rec.ref+' and quotation':'your request '+rec.ref)+' here (private link, please do not share): '+url;
  var m=null;try{m=await rpc('cx_message_prepare',{p_type:kind==='enquiry'?'enquiry':'request',p_subject:id,p_template:tpl,p_body:'Private link sent (link not stored)'})}catch(e){}
  var dv=document.createElement('div');dv.className='ov';dv.innerHTML='<div class="mod"><h3>Private link ready</h3><p class="mut">Check it, then send it from your own WhatsApp. Nothing is sent automatically.'+(m&&m.already_sent?' A message of this kind was already marked as sent today.':'')+'</p><textarea readonly rows="5" style="width:100%">'+esc(body)+'</textarea><div class="seg" style="margin-top:10px"><button id="cxc">Close</button><button id="cxcp">Copy</button><a id="cxwa" target="_blank" rel="noopener" class="on" style="text-decoration:none;padding:10px 14px;border-radius:10px;text-align:center;flex:1" href="'+esc(waLink(rec.phone,body))+'">Open WhatsApp</a></div></div>';
  document.body.appendChild(dv);dv.querySelector('#cxc').onclick=function(){dv.remove()};dv.querySelector('#cxcp').onclick=function(){if(navigator.clipboard)navigator.clipboard.writeText(body).then(function(){toast('Copied')})};
  dv.querySelector('#cxwa').onclick=function(){if(m&&m.id)rpc('cx_message_mark_sent',{p_id:m.id}).catch(function(){})}};
window.cxwFlag=async function(k,on){if(on&&!await askYes('Turn this feature ON for customers on the website?'))return;await act('cx_flag_set',{p_key:k,p_on:on},on?'Switched on':'Switched off')};
window.cxwNum=async function(k,l){var v=await askText(l,'','number');if(v===null||v==='')return;await act('cx_setting_set',{p_key:k,p_value:+v},'Saved')};

window.CXS={page:page,count:function(){return CX.loaded?CX.enq.filter(function(e){return e.status==='NEW'}).length+CX.req.filter(function(r){return r.status==='NEW'}).length:0}};
})();
