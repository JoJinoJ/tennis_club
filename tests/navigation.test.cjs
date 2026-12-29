const {test}=require('node:test');const assert=require('node:assert/strict');const vm=require('node:vm');
const {readFileSync}=require('node:fs');const path=require('node:path');const {JSDOM}=require('jsdom');
const html=readFileSync(path.join(__dirname,'../index.html'),'utf8');
const nav=html.slice(html.indexOf('let modalBackAction='),html.indexOf('function showTournaments('));
function fixture(){
 const dom=new JSDOM('<body><button id="builderBack"></button><section id="builder" hidden></section><dialog id="modal"><button id="modalBack"></button><h2 id="modalTitle"></h2><div id="modalBody"></div></dialog></body>');
 const d=dom.window.document,modal=d.getElementById('modal'),builder=d.getElementById('builder');
 modal.showModal=()=>{modal.open=true;};modal.close=()=>{modal.open=false;};
 let confirmation=true,prompts=0,home=0,list=null,error=null;
 const ctx=vm.createContext({window:dom.window,document:d,builder,$:id=>d.getElementById(id),
 confirm:()=>{prompts++;return confirmation;},notify:e=>{error=e;},showHome:()=>{builder.hidden=true;home++;},openList:s=>{list=s;},activeListScope:'history'});
 vm.runInContext(nav,ctx);
 return {ctx,d,modal,builder,set confirmation(v){confirmation=v;},get prompts(){return prompts;},get home(){return home;},get list(){return list;},get error(){return error;}};
}
test('all dialogs have a labelled top-left button and top-level back closes the dialog',async()=>{
 const doc=new JSDOM(html).window.document;assert(doc.querySelector('.dialog-nav #modalBack'));assert(doc.querySelector('#modalBack').getAttribute('aria-label'));
 const f=fixture();f.ctx.showModal('Inbox','<p>Notification</p>');assert(f.modal.open);assert.equal(await f.ctx.appGoBack(),true);assert.equal(f.modal.open,false);assert.equal(await f.ctx.appGoBack(),false);
});
test('nested back invokes the screen return handler without submitting the form',async()=>{
 const f=fixture();f.ctx.showModal('Schedule','<form><input value="10"><button id="cancelSchedule" type="button">Back</button><button type="submit">Save</button></form>');
 let returned=0,submitted=0;f.d.querySelector('form').onsubmit=()=>submitted++;f.d.getElementById('cancelSchedule').onclick=()=>returned++;
 await f.ctx.appGoBack();assert.equal(returned,1);assert.equal(submitted,0);assert(f.modal.open);
});
test('unsaved changes can cancel back, while explicit parent routes remain usable',async()=>{
 const f=fixture();let returned=0;f.ctx.showModal('Score','<form><input value="6"></form>');f.ctx.setModalBack(()=>returned++);f.d.getElementById('modalBody').dataset.backDirty='true';
 f.confirmation=false;await f.ctx.appGoBack();assert.equal(returned,0);assert.equal(f.d.querySelector('input').value,'6');
 f.confirmation=true;await f.ctx.appGoBack();assert.equal(returned,1);assert.equal(f.prompts,2);
 f.ctx.showModal('Another','<p>new route</p>');await f.ctx.appGoBack();assert.equal(returned,1,'old parent must not leak into next dialog');
});
test('disabled return controls and concurrent back operations do not skip screens',async()=>{
 const f=fixture();f.ctx.showModal('Saving','<button id="catBack" disabled>Back</button>');let calls=0;
 f.d.getElementById('catBack').onclick=()=>calls++;await f.ctx.appGoBack();assert.equal(calls,0);assert(f.modal.open);
 let finish;f.d.getElementById('catBack').disabled=false;f.d.getElementById('catBack').onclick=()=>{calls++;return new Promise(r=>finish=r);};
 const first=f.ctx.appGoBack();await f.ctx.appGoBack();assert.equal(calls,1);finish();await first;assert.equal(f.d.getElementById('modalBack').disabled,false);
});
test('builder back uses the previous-step control; tournament details return to their list',async()=>{
 const f=fixture();f.builder.hidden=false;f.builder.innerHTML='<button id="previousStep">Previous</button>';f.builder.dataset.backDirty='true';let step=2;
 f.d.getElementById('previousStep').onclick=()=>step--;await f.ctx.appGoBack();assert.equal(step,1);assert.equal(f.prompts,0);
 f.builder.dataset.backDirty='false';f.builder.replaceChildren();await f.ctx.appGoBack();assert.equal(f.home,1);assert.equal(f.list,'history');
});
test('sports creation back preserves values across steps and respects save lock',async()=>{
 const f=fixture();f.builder.hidden=false;f.ctx.window.scrollTo=()=>{};f.ctx.calendarPeriods=()=>({});f.ctx.calendarPeriodMode=()=> 'both';f.ctx.FormData=f.ctx.window.FormData;f.ctx.openCreationChoice=()=>{};
 f.builder.innerHTML='<span data-event-step="0"></span><span data-event-step="1"></span><span data-event-step="2"></span><h2 id="eventStepTitle"></h2><p id="eventStepHint"></p><form id="eventForm"><fieldset data-event-panel="0"><input name="name" value="Tournament"><input name="venue" value="Court"><input name="start" value="2027-01-01"><input name="end" value="2027-01-01"></fieldset><fieldset data-event-panel="1"><textarea name="courts">1</textarea></fieldset><fieldset data-event-panel="2"><input name="pin" value="1234"></fieldset><p id="eventWizardError"></p><button id="eventPrevious" type="button">Back</button><button id="eventNext" type="submit">Next</button></form>';
 const source=html.slice(html.indexOf('function bindEventCreationSteps('),html.indexOf('\nfunction categoryEdit('));vm.runInContext(source,f.ctx);
 const form=f.d.getElementById('eventForm');f.ctx.bindEventCreationSteps(form,async()=>{});form.elements.name.value='Edited name';
 await form.onsubmit({preventDefault(){}});assert.equal(f.d.querySelector('[data-event-panel="1"]').hidden,false);
 await f.ctx.appGoBack();assert.equal(f.d.querySelector('[data-event-panel="0"]').hidden,false);assert.equal(form.elements.name.value,'Edited name');
});
