const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');
const {readFileSync}=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const html=readFileSync(process.env.TC_NOTIFICATION_TEST_HTML||path.join(__dirname,'../index.html'),'utf8');
const code=html.slice(html.indexOf('let notificationItems='),html.indexOf('\nfunction statsSummary('));
const note={event_key:'partner:t:r:pending',body:'A requests your partnership',tournament_id:'t'};
const defer=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};};
function fixture(options={}){
 const dom=new JSDOM('<div id="notificationCount"></div><button id="notificationButton"></button><div id="modal"></div>');
 const d=dom.window.document;let opened=null,writes=0,partnerCalls=0;
 const ctx=vm.createContext({document:d,window:dom.window,expectedUserId:'u',tournaments:options.tournaments||[],
 $:id=>d.getElementById(id),showModal:(_title,body)=>{d.getElementById('modal').innerHTML=body;},
 busy:async(button,fn)=>{if(button.disabled)return;button.disabled=true;try{return await fn();}finally{button.disabled=false;}},
 rpc:async(name,args)=>{if(name==='tournament_partner_notes_v01016'){partnerCalls++;return options.partners?options.partners(partnerCalls):[note];}if(name==='competition_view'){if(options.brokenTournament)throw Error('Failed competition');return {me:'u',entries:[],matches:[]};}throw Error(name);},
 db:{rpc:async()=>({data:[],error:null}),from:()=>({select:()=>({eq:async()=>({data:(options.reads||[]).map(event_key=>({event_key})),error:null})}),upsert:async()=>{writes++;return {error:null};}})},
 verifyIdentity:async()=>({id:'u'}),loadTournaments:async()=>{ctx.tournaments.push({id:'t',name:'Tournament',capacity:8});},standardPartners:async t=>{opened=t;},
 dateLabel:()=>'',console:{warn:()=>{}}
 });
 vm.runInContext(code,ctx);
 return {ctx,d,get opened(){return opened;},get writes(){return writes;},get partnerCalls(){return partnerCalls;}};
}
test('opening inbox during background load waits and renders the new request',async()=>{
 const gate=defer();const f=fixture({partners:()=>gate.promise});
 const first=f.ctx.loadNotifications();f.ctx.showNotifications();
 let completed=false;const second=f.ctx.loadNotifications().then(()=>{completed=true;});
 await Promise.resolve();assert.equal(completed,false,'second caller must wait for the active load');
 gate.resolve([note]);await Promise.all([first,second]);
 assert.match(f.d.getElementById('notificationList').textContent,/A requests/);
 assert.equal(f.writes,0,'opening must not mark notifications read');
});
test('push refresh waits for an older request then reads a fresh snapshot',async()=>{
 const gate=defer();const f=fixture({partners:n=>n===1?gate.promise:[note]});
 const initial=f.ctx.loadNotifications();const push=f.ctx.loadNotifications({fresh:true});
 gate.resolve([]);await Promise.all([initial,push]);f.ctx.showNotifications();
 assert.equal(f.partnerCalls,2);assert.match(f.d.getElementById('notificationList').textContent,/A requests/);
});
test('one inaccessible tournament cannot hide partner notices and missing cache entries are resolved on click',async()=>{
 const f=fixture({tournaments:[{id:'old',status:'started',joined:true}],brokenTournament:true});
 await f.ctx.loadNotifications();f.ctx.showNotifications();
 const b=f.d.querySelector('#notificationList button');assert(b);assert.match(b.textContent,/A requests/);
 assert.match(f.d.getElementById('notificationList').textContent,/일부 알림/);
 await b.onclick({currentTarget:b});assert.equal(f.opened.id,'t');assert.equal(f.opened.capacity,8);
});
test('already-read requests remain visible and are labelled, without resetting read state',async()=>{
 const f=fixture({reads:[note.event_key]});await f.ctx.loadNotifications();f.ctx.showNotifications();
 assert.match(f.d.querySelector('#notificationList button').textContent,/읽음/);
 assert.match(f.d.getElementById('notificationList').textContent,/새 알림 0개/);assert.equal(f.writes,0);
});
test('failed requests show a retry state, not an empty inbox, and keep the last known list',async()=>{
 let offline=false;const f=fixture({partners:()=>{if(offline)throw Error('offline');return [note];}});
 await f.ctx.loadNotifications();offline=true;await f.ctx.loadNotifications();f.ctx.showNotifications();
 assert.match(f.d.getElementById('notificationList').textContent,/일부 알림/);assert.match(f.d.getElementById('notificationList').textContent,/A requests/);
 assert(f.d.getElementById('notificationRefresh'));
});
test('late response for previous account does not populate the new account inbox',async()=>{
 const gate=defer();const f=fixture({partners:()=>gate.promise});const loading=f.ctx.loadNotifications();
 f.ctx.expectedUserId='different';gate.resolve([note]);await loading;f.ctx.showNotifications();
 assert.equal(f.d.querySelector('#notificationList button'),null);
});
