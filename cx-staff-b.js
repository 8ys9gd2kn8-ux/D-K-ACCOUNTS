/* Partners' Books - Customer requests, Release B: review approval, quiz category mapping, package list, switches. Loaded on demand by cx-staff.js.
   cxv* functions only look; cxw* change data (the database re-checks the role either way). */
(function(){
'use strict';
var B={loaded:false,err:'',rev:[],revFilter:'PENDING',quiz:null,ins:null,pkg:[],set:{},busy:false,chk:{}};
var can=function(){return ROLE==='full'||ROLE==='shop'};
var ugx=function(n){return 'UGX '+Math.round(+n||0).toLocaleString('en-US')};
var dt=function(d){if(!d)return '';try{return new Date(d).toLocaleString('en-GB',{timeZone:'Africa/Kampala',day:'numeric',month:'short',year:'2-digit',hour:'2-digit',minute:'2-digit'})}catch(e){return ''}};
var star=function(n){return n?'★'.repeat(n)+'☆'.repeat(5-n):'—'};
async function rpc(fn,a){var r=await sb.rpc(fn,a||{});if(r.error)throw r.error;var d=r.data;if(d&&d.ok===false)throw new Error(d.message||d.error||'Not allowed');return d}
async function load(){B.err='';
  try{var j=await Promise.all([rpc('cx_review_queue',{}),rpc('cx_quiz_status'),rpc('cx_quiz_insights'),rpc('cx_package_staff_list'),rpc('cx_bsettings')]);B.rev=j[0]||[];B.quiz=j[1];B.ins=j[2];B.pkg=j[3]||[];B.set=j[4]||{}}
  catch(e){B.err=String((e&&e.message)||e)}B.loaded=true}
async function act(fn,args,ok){if(B.busy)return;B.busy=true;try{var d=await rpc(fn,args);if(ok)toast(ok);await load();return d}catch(e){toast(String((e&&e.message)||e).slice(0,200))}finally{B.busy=false;schedRender()}}
function revTab(){
  var f=B.revFilter,list=B.rev.filter(function(r){return f==='ALL'||r.status===f});
  var seg=['PENDING','APPROVED','HIDDEN','REJECTED','WITHDRAWN','ALL'].map(function(s){return '<button class="'+(f===s?'on':'')+'" onclick="cxvRevFilter(\''+s+'\')">'+s.charAt(0)+s.slice(1).toLowerCase()+' ('+(s==='ALL'?B.rev.length:B.rev.filter(function(r){return r.status===s}).length)+')</button>'}).join('');
  return '<div class="mut">Reviews only appear on the website after you approve them, and only while "Show approved reviews" is on. Check each comment for phone numbers, addresses or abuse.</div><div class="seg" style="flex-wrap:wrap;margin-top:8px">'+seg+'</div>'+
    (list.length?list.map(function(r){var fl=(r.flags||[]);return '<div class="card"><div class="row"><span><b>'+star(r.overall)+'</b> · order '+esc(r.order_no)+'</span><span class="bd">'+esc(r.status)+'</span></div>'+
      (r.comment?'<p>'+esc(r.comment)+'</p>':'<p class="mut">No comment.</p>')+
      '<div class="mut">Service '+star(r.service)+' · Delivery '+star(r.delivery)+' · Fulfilment '+star(r.fulfilment)+' · Finding products '+star(r.finding)+'</div>'+
      '<div class="mut">Customer: '+esc(r.customer||'')+' · '+esc(r.phone||'')+' (staff only)</div><div class="mut">Will show publicly as: <b>'+esc(r.public_label)+'</b> · '+dt(r.created_at)+'</div>'+
      (fl.length?'<div class="warn">May contain personal details: '+esc(fl.join(', '))+'</div>':'')+(r.reason?'<div class="mut">Reason: '+esc(r.reason)+'</div>':'')+(r.decided_by?'<div class="mut">Decided by '+esc(r.decided_by)+' · '+dt(r.decided_at)+'</div>':'')+
      (can()?'<div class="seg" style="margin-top:8px;flex-wrap:wrap">'+
        (fl.length&&(r.status==='PENDING'||r.status==='HIDDEN')?'<label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="cxchk-'+esc(r.id)+'" style="width:auto"> I checked it</label>':'')+
        ((r.status==='PENDING'||r.status==='HIDDEN')?'<button class="on" onclick="cxwRev(\''+esc(r.id)+'\',\'approve\')">Approve</button>':'')+
        (r.status==='PENDING'?'<button onclick="cxwRev(\''+esc(r.id)+'\',\'reject\')">Reject</button>':'')+
        (r.status==='APPROVED'?'<button onclick="cxwRev(\''+esc(r.id)+'\',\'hide\')">Hide</button>':'')+'</div>':'')+'</div>'}).join(''):'<p class="mut">Nothing here.</p>')}
function quizTab(){
  var q=B.quiz||{},unm=q.unmapped||[];
  return '<div class="card"><h3 style="margin-top:0">Quiz category mapping</h3><div class="mut">Tell the quiz which categories are alcoholic and which are not. The quiz stays hidden from customers until every category that has products on the website is mapped. Under-18 and non-alcoholic choices rely on this, so please check each one.</div>'+
    (unm.length?'<div class="warn">Not mapped yet: '+esc(unm.join(', '))+'. The quiz is hidden from customers.</div>':'<div class="mut" style="margin-top:6px">All categories are mapped.'+(q.switch_on?' The quiz is ON.':' The quiz switch is OFF.')+'</div>')+
    (q.categories||[]).map(function(c){return '<div class="row"><span>'+esc(c.category)+' <span class="mut">('+esc(c.products)+' products)</span>'+(c.confirmed_by?'<div class="mut">Set by '+esc(c.confirmed_by)+' · '+dt(c.confirmed_at)+'</div>':'')+'</span>'+
      (can()?'<span><button class="'+(c.kind==='alcoholic'?'on':'')+'" onclick="cxwMap(\''+encodeURIComponent(c.category)+'\',\'alcoholic\')">Alcoholic</button><button class="'+(c.kind==='non_alcoholic'?'on':'')+'" onclick="cxwMap(\''+encodeURIComponent(c.category)+'\',\'non_alcoholic\')">Non-alcoholic</button></span>':'<b>'+esc(c.kind==='alcoholic'?'Alcoholic':c.kind==='non_alcoholic'?'Non-alcoholic':'Not mapped')+'</b>')+'</div>'}).join('')+'</div>'+
    '<div class="card"><h3 style="margin-top:0">Quiz statistics (anonymous)</h3><div class="mut">No names, phones or identifiers are kept. Last 30 days:</div>'+
    ((B.ins&&B.ins.last_30_days||[]).length?(B.ins.last_30_days).map(function(x){return '<div class="row"><span>'+esc(x.dimension)+': '+esc(x.value)+'</span><b>'+esc(x.n)+'</b></div>'}).join(''):'<div class="mut">No answers yet.</div>')+
    '<div class="mut" style="margin-top:6px">Detailed rows kept: '+esc(B.ins&&B.ins.raw_rows)+' (removed after '+esc(B.ins&&B.ins.retention_days)+' days).</div>'+(ROLE==='full'?'<div class="seg" style="margin-top:8px"><button onclick="cxwQuizPurge()">Remove expired detail rows now</button></div>':'')+'</div>'}
function pkgTab(){return '<div class="mut">Packages customers have saved. Quotation requests also appear under Enquiries. Staff only see the package, never a customer phone from this list.</div>'+(B.pkg.length?B.pkg.map(function(p){return '<div class="card"><div class="row"><span><b>'+esc(p.name)+'</b> <span class="mut">'+esc(p.occasion)+' · '+esc(p.lines)+' items · '+dt(p.updated_at)+'</span></span><span class="bd">'+esc(p.status)+'</span></div>'+(p.enquiry_ref?'<div class="mut">Enquiry '+esc(p.enquiry_ref)+'</div>':'')+(can()?'<div class="seg"><button onclick="cxwRevoke(\''+esc(p.id)+'\')">Revoke this customer\'s package link</button></div>':'')+'</div>'}).join(''):'<p class="mut">No saved packages.</p>')}
function setTab(){
  var g=function(k){return B.set[k]===undefined?'':String(B.set[k])};
  var flag=function(k,l,d){return '<div class="row"><span><b>'+l+'</b><div class="mut">'+d+'</div></span>'+(ROLE==='full'?'<button class="'+(g(k)==='1'?'on':'')+'" onclick="cxwBFlag(\''+k+'\','+(g(k)==='1'?'false':'true')+')">'+(g(k)==='1'?'ON · turn off':'OFF · turn on')+'</button>':'<span class="bd">'+(g(k)==='1'?'ON':'OFF')+'</span>')+'</div>'};
  var num=function(k,l){return '<div class="row"><span>'+l+'</span>'+(ROLE==='full'?'<button onclick="cxwBNum(\''+k+'\',\''+l.replace(/'/g,'')+'\')">'+esc(g(k))+' · change</button>':'<b>'+esc(g(k))+'</b>')+'</div>'};
  return '<div class="card"><h3 style="margin-top:0">Release B switches</h3><div class="mut">All start OFF. Turning one off hides it at once and keeps the data.</div>'+
    flag('f_packages','Build your own package','Customers can save drinks packages, add them to the cart, or request a quotation (quotation requests also need "Event and bulk enquiries" ON).')+
    flag('f_reviews_submit','Accept reviews','Customers can review delivered orders. Nothing is shown until you approve it.')+
    flag('f_reviews_public','Show approved reviews','Approved reviews appear on the website.')+
    flag('f_quiz','Product discovery quiz','Stays hidden until every category is mapped (see Quiz tab).')+
    flag('f_quiz_promo','Quiz: favour products on promotion','Promotions only break ties after budget fit. Needs the quiz ON.')+
    flag('f_quiz_save','Quiz: keep anonymous statistics','Only coded answers, no identifiers.')+'</div>'+
    '<div class="card"><h3 style="margin-top:0">Limits</h3>'+num('rev_window_days','Days after delivery a review is allowed')+num('rev_min_avg','Reviews needed before an average is shown')+num('owner_days','Saved package link days')+num('pkg_max_lines','Products per package')+num('pkg_max_drafts','Saved packages per phone')+num('quiz_retention_days','Quiz detail retention days')+num('qb1_max','Budget band 1 upper limit (UGX)')+num('qb2_max','Budget band 2 upper limit (UGX)')+num('qb3_max','Budget band 3 upper limit (UGX)')+'</div>'}
function page(tab){
  if(!B.loaded){load().then(function(){schedRender()});return '<p class="mut">Loading…</p>'}
  if(B.err)return '<div class="warn">Release B is not installed yet or could not be read: '+esc(B.err)+'</div><div class="seg"><button onclick="cxvBReload()">Try again</button></div>';
  return (tab==='rev'?revTab():tab==='quiz'?quizTab():tab==='pkg'?pkgTab():setTab())+'<div class="mut" style="margin-top:10px"><button onclick="cxvBReload()">Refresh</button></div>'}
function count(){return B.loaded?B.rev.filter(function(r){return r.status==='PENDING'}).length:0}
window.cxvRevFilter=function(f){B.revFilter=f;schedRender()};
window.cxvBReload=function(){B.loaded=false;load().then(function(){schedRender()})};
window.cxwRev=async function(id,dec){var reason='';
  if(dec==='reject'||dec==='hide'){reason=await askText('Reason (kept in the audit record; the customer is not told)','');if(!reason||reason.trim().length<3)return}
  var el=document.getElementById('cxchk-'+id);var checked=el?el.checked:false;
  if(dec==='approve'){var r=B.rev.find(function(x){return x.id===id});if(r&&(r.flags||[]).length&&!checked){toast('Tick "I checked it" first');return}if(!await askYes('Publish this review? It will show as "'+(r?r.public_label:'')+'".'))return}
  await act('cx_review_moderate',{p_id:id,p_decision:dec,p_reason:reason,p_checked:checked},'Done')};
window.cxwMap=async function(cat,kind){var c=decodeURIComponent(cat);if(!await askYes('Mark "'+c+'" as '+(kind==='alcoholic'?'ALCOHOLIC':'NON-alcoholic')+'? This decides who can be shown these products in the quiz.'))return;await act('cx_quiz_map_set',{p_category:c,p_kind:kind},'Saved')};
window.cxwQuizPurge=async function(){if(!await askYes('Remove quiz detail rows older than the retention period? Anonymous counts are kept.'))return;await act('cx_quiz_purge',{},'Done')};
window.cxwRevoke=async function(id){if(!await askYes('Revoke this customer\'s package link? Their saved packages stop opening on their phone.'))return;await act('cx_owner_revoke',{p_draft:id},'Link revoked')};
window.cxwBFlag=async function(k,on){if(on&&!await askYes('Turn this on for customers now?'))return;await act('cx_bflag_set',{p_key:k,p_on:on},on?'Turned on':'Turned off')};
window.cxwBNum=async function(k,l){var v=await askText(l,String(B.set[k]||''));if(v===null||v==='')return;await act('cx_bsetting_set',{p_key:k,p_value:Number(v)},'Saved')};
window.CXSB={page:page,count:count};
})();
