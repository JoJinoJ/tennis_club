const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const {JSDOM}=require('jsdom');
const html=readFileSync(require('node:path').join(__dirname,'../index.html'),'utf8');
const code=html.slice(html.indexOf('async function standardPartners('),html.indexOf('async function sportOwnerNames('));
function fixture(overrides={}){
 const dom=new JSDOM('<body><div id="modal"></div></body>');
 const d=dom.window.document;
 const v={me:'a',format:'doubles',status:'open',archived:false,players:[{id:'a',name:'A'},{id:'b',name:'<img src=x onerror=alert(1)>'},{id:'c',name:'C'},{id:'d',name:'D'}],entries:[],partnerRequests:[],...overrides};
 const calls=[],t={id:'t',name:'Test',capacity:8,format:'복식',formula:'knockout',pairs:'random'};
 const ctx=vm.createContext({document:d,window:dom.window,$:id=>d.getElementById(id),
  showModal:(title,body)=>{d.getElementById('modal').innerHTML=body;},
  escapeText:s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])),
  loadNtrp:async()=>{},ntrpLabel:()=> ' · NTRP 3.0',entryNtrpNames:()=> 'Team',
  rpc:async(name,args)=>{calls.push({name,args});return v;},loadNotifications:async()=>{},
  busy:async(button,fn)=>{if(button.disabled)return;button.disabled=true;try{return await fn();}finally{button.disabled=false;}},
  watchSportView:()=>{},confirm:()=>true,renderCompetition:()=>{},refresh:async()=>{},notify:()=>{}
 });
 dom.window.competition=async()=>{};vm.runInContext(code,ctx);
 const click=async id=>{const el=d.getElementById(id);assert(el,id);await el.onclick({currentTarget:el});};
 return {dom,d,v,t,ctx,calls,click};
}
test('request picker excludes busy/self, escapes names and sends the selected player',async()=>{
 const f=fixture({partnerRequests:[{id:'r',requester:'c',recipient:'d',status:'accepted'}]});
 await f.ctx.standardPartners(f.t,f.v);
 const select=f.d.getElementById('standardPartnerTarget');
 assert.deepEqual([...select.options].map(o=>o.value),['','b']);assert.equal(f.d.querySelector('img'),null);
 assert.equal(f.d.getElementById('standardPartnerSend').disabled,true);
 select.value='b';select.onchange();await f.click('standardPartnerSend');
 const call=f.calls.find(c=>c.name==='tournament_partner_v01016');assert.equal(call.args.action,'request');assert.equal(call.args.target,'b');assert.equal(call.args.tid,'t');
});
test('recipient can accept or reject; sender can only cancel',async()=>{
 for(const [id,action] of [['standardPartnerAccept','accept'],['standardPartnerReject','reject']]){
  const f=fixture({me:'b',partnerRequests:[{id:'r',requester:'a',recipient:'b',status:'pending'}]});
  await f.ctx.standardPartners(f.t,f.v);assert.equal(f.d.getElementById('standardPartnerCancel'),null);
  await f.click(id);const c=f.calls.find(c=>c.name==='tournament_partner_v01016');assert.equal(c.args.action,action);assert.equal(c.args.request_id,'r');
 }
 const f=fixture({partnerRequests:[{id:'r',requester:'a',recipient:'b',status:'pending'}]});
 await f.ctx.standardPartners(f.t,f.v);assert.equal(f.d.getElementById('standardPartnerAccept'),null);await f.click('standardPartnerCancel');assert.equal(f.calls[0].args.action,'cancel');
});
test('accepted pair can be dissolved, but non-members and started/archived events are read-only',async()=>{
 const pairs=[{id:'r',requester:'a',recipient:'b',status:'accepted'}];
 const f=fixture({partnerRequests:pairs});await f.ctx.standardPartners(f.t,f.v);assert.match(f.d.body.textContent,/내 파트너/);await f.click('standardPartnerCancel');assert.equal(f.calls[0].args.request_id,'r');
 for(const overrides of [{me:'owner'},{status:'started'},{archived:true}]){
  const f=fixture({partnerRequests:pairs,...overrides});await f.ctx.standardPartners(f.t,f.v);
  assert.equal(f.d.querySelector('#standardPartnerCancel,#standardPartnerSend,#standardPartnerAccept'),null);
 }
 const single=fixture({format:'singles'});await assert.rejects(single.ctx.standardPartners(single.t,single.v));
});
test('pending requests prevent start and accepted partners begin adjacent in the manual draw',async()=>{
 const f=fixture({partnerRequests:[{id:'r',requester:'a',recipient:'c',status:'accepted'}]});
 f.t.pairs='fixed';f.ctx.drawSetup(f.t,f.v);
 assert.deepEqual([...f.d.querySelectorAll('[data-seed]')].map(e=>e.dataset.seed),['a','c','b','d']);
 const down=f.d.querySelector('[data-down="1"]');down.onclick();await f.click('startCompetition');
 assert.match(f.d.getElementById('drawError').textContent,/같은 팀/);assert.equal(f.calls.length,0);
 const p=fixture({partnerRequests:[{id:'r',requester:'a',recipient:'b',status:'pending'}]});p.ctx.drawSetup(p.t,p.v);assert.equal(p.d.getElementById('startCompetition').disabled,true);
});
test('partner notification opens the request screen',async()=>{
 const f=fixture();let opened=false,read=false;
 Object.assign(f.ctx,{notificationLoad:null,notificationError:'',expectedUserId:'a',notificationItems:[{key:'test',title:'Partner',detail:'Request',t:f.t,partner:true}],notificationReads:new Set(),markNotifications:async()=>{read=true;},standardPartners:async t=>{opened=t.id==='t';}});
 const fn=html.slice(html.indexOf('function showNotifications(){'),html.indexOf('\nbell.onclick='));
 vm.runInContext(fn,f.ctx);f.ctx.showNotifications();
 const button=f.d.querySelector('#notificationList button');await button.onclick({currentTarget:button});assert(read&&opened);
});
