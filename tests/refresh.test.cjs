const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');
const {readFileSync}=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const html=readFileSync(path.join(__dirname,'../index.html'),'utf8');
const busySource=html.slice(html.indexOf('const busy=async('),html.indexOf('\n',html.indexOf('\n};',html.indexOf('const busy=async('))+1));
const controls=[...html.matchAll(/<button\b[^>]*>.*?<\/button>/g)].map(m=>m[0]).filter(s=>s.includes('새로고침'));
function fixture(markup=controls[0]){
 const dom=new JSDOM(markup);const button=dom.window.document.querySelector('button');const errors=[];
 const ctx=vm.createContext({notify:m=>errors.push(m)});vm.runInContext(busySource+'\nthis.runBusy=busy;',ctx);
 return {button,errors,run:fn=>ctx.runBusy(button,fn)};
}
test('all six refresh controls share accessible compact markup, including event and inbox',()=>{
 assert.equal(controls.length,6);
 const ids=[];for(const markup of controls){const {button}=fixture(markup);ids.push(button.id);assert(button.classList.contains('list-refresh'));assert.equal(button.type,'button');assert.equal(button.getAttribute('aria-busy'),'false');assert(button.getAttribute('aria-label'));assert(button.querySelector('svg[aria-hidden="true"]'));assert(button.querySelector('.refresh-label[aria-live="polite"]'));}
 assert.deepEqual(ids.sort(),['eventRefresh','notificationRefresh','refreshCompetition','refreshDetail','refreshList','standardPartnerRefresh'].sort());
});
test('refresh stays busy until completion and repeated activation cannot start another request',async()=>{
 for(const markup of controls){const f=fixture(markup);let release,calls=0;
 const job=f.run(()=>{calls++;return new Promise(r=>release=r);});
 assert(f.button.disabled);assert(f.button.classList.contains('is-loading'));assert.equal(f.button.getAttribute('aria-busy'),'true');assert.equal(f.button.querySelector('.refresh-label').textContent,'업데이트 중');
 await f.run(()=>calls++);assert.equal(calls,1);release();await job;
 assert.equal(f.button.disabled,false);assert.equal(f.button.getAttribute('aria-busy'),'false');assert.equal(f.button.querySelector('.refresh-label').textContent,'새로고침');
 }
});
test('failed refresh exposes error and permits retry',async()=>{
 const f=fixture();await f.run(()=>{throw Error('offline');});assert.deepEqual(f.errors,['offline']);assert(!f.button.disabled);assert(!f.button.classList.contains('is-loading'));
 let retried=false;await f.run(()=>{retried=true;});assert(retried);
});
test('normal action buttons keep their labels and duplicate-submit protection',async()=>{
 const f=fixture('<button type="submit">Save result</button>');let release,calls=0;
 const job=f.run(()=>{calls++;return new Promise(r=>release=r);});await f.run(()=>calls++);
 assert.equal(f.button.textContent,'Save result');assert.equal(f.button.getAttribute('aria-busy'),null);assert.equal(calls,1);release();await job;assert(!f.button.disabled);
});
