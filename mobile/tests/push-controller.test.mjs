import test from 'node:test';
import assert from 'node:assert/strict';
import {createPushController} from '../src/push-controller.mjs';

function fixture(){
 const values=new Map(),events={},calls=[],writes=[];
 const state={permission:'prompt',request:'granted',automatic:true,token:'token-one',fail:false,opened:0,received:0};
 const storage={getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
 const plugin={addListener:async(name,fn)=>{calls.push('listen:'+name);events[name]=fn;},
 checkPermissions:async()=>({receive:state.permission}),
 requestPermissions:async()=>{calls.push('permission');state.permission=state.request;return {receive:state.request};},
 createChannel:async()=>{},register:async()=>{calls.push('register');if(state.automatic)queueMicrotask(()=>events.registration({value:state.token}));},
 unregister:async()=>{calls.push('unregister');},removeAllDeliveredNotifications:async()=>{calls.push('clear');}};
 const controller=createPushController(plugin,storage,()=> '00000000-0000-4000-8000-000000000001');
 const account=id=>({userId:id,rpc:async(name,args)=>{if(state.fail)throw Error('offline');writes.push({user:id,name,args});},onOpen:()=>state.opened++,onReceived:()=>state.received++});
 return {controller,account,state,storage,events,calls,writes};
}
test('permission is requested by the user; token rotation keeps the same installation',async()=>{
 const f=fixture();f.controller.bind(f.account('A'));await f.controller.flush();assert(!f.calls.includes('register'));
 await f.controller.enable();assert.equal(f.storage.getItem('tc.nativePushUser'),'A');assert.equal(f.writes[0].args.p_token,'token-one');
 f.events.registration({value:'token-two'});await f.controller.flush();assert.equal(f.writes[1].args.p_token,'token-two');assert.equal(f.writes[0].args.p_device_id,f.writes[1].args.p_device_id);
 assert.equal(f.calls.filter(x=>x.startsWith('listen:')).length,4);
});
test('denied permission never registers a token',async()=>{
 const f=fixture();f.state.request='denied';f.controller.bind(f.account('A'));
 await assert.rejects(f.controller.enable(),/알림을 허용/);assert.equal(f.writes.length,0);assert(!f.calls.includes('register'));
});
test('logout unregisters before account switch and clears system notifications',async()=>{
 const f=fixture();f.controller.bind(f.account('A'));await f.controller.enable();await f.controller.disable();f.controller.clearAccount();
 assert.equal(f.writes.at(-1).name,'push_native_unregister_v01015');assert(f.calls.includes('unregister')&&f.calls.includes('clear'));assert.equal(f.storage.getItem('tc.nativePushUser'),null);
 f.controller.bind(f.account('B'));await f.controller.flush();assert.equal(f.writes.filter(x=>x.user==='B').length,0);
 await f.controller.enable();assert.equal(f.writes.at(-1).user,'B');
});
test('failed registration does not report enabled; failed unregister prevents unsafe logout',async()=>{
 const f=fixture();f.controller.bind(f.account('A'));f.state.fail=true;
 await assert.rejects(f.controller.enable(),/offline/);assert.equal(f.storage.getItem('tc.nativePushUser'),null);
 f.state.fail=false;await f.controller.enable();f.state.fail=true;
 await assert.rejects(f.controller.disable(),/offline/);assert.equal(f.storage.getItem('tc.nativePushUser'),'A');assert(!f.calls.includes('unregister'));
});
test('a late registration event cannot re-enable notifications during logout',async()=>{
 const f=fixture();f.state.automatic=false;f.controller.bind(f.account('A'));
 const enabling=f.controller.enable();const rejected=assert.rejects(enabling,/로그인 계정/);
 while(!f.calls.includes('register'))await new Promise(r=>setTimeout(r,0));
 const disabling=f.controller.disable();f.events.registration({value:'late-token'});await rejected;await disabling;
 assert.equal(f.writes.filter(x=>x.name==='push_native_register_v01015').length,0);assert.equal(f.storage.getItem('tc.nativePushUser'),null);
});
test('notification taps and foreground callbacks are scoped to the logged-in recipient',async()=>{
 const f=fixture();await f.controller.flush();f.events.pushNotificationActionPerformed({notification:{data:{recipient_id:'A'}}});
 f.controller.bind(f.account('A'));assert.equal(f.state.opened,1);
 f.events.pushNotificationReceived({data:{recipient_id:'B'}});assert.equal(f.state.received,0);
 f.events.pushNotificationReceived({data:{recipient_id:'A'}});assert.equal(f.state.received,1);
 f.controller.clearAccount();f.events.pushNotificationActionPerformed({notification:{data:{recipient_id:'A'}}});f.controller.bind(f.account('B'));assert.equal(f.state.opened,1);
});
test('returning users refresh granted registration without another permission prompt',async()=>{
 const f=fixture();f.storage.setItem('tc.nativePushUser','A');f.state.permission='granted';f.controller.bind(f.account('A'));await f.controller.flush();
 assert.equal(f.writes[0].name,'push_native_register_v01015');assert(!f.calls.includes('permission'));
 f.state.permission='denied';await f.controller.resume();assert.equal(f.writes.at(-1).name,'push_native_unregister_v01015');assert.equal(f.storage.getItem('tc.nativePushUser'),null);
});

test('resuming refreshes the inbox even when push registration is not enabled',async()=>{
 const f=fixture();let refreshes=0;
 f.controller.bind({...f.account('A'),onResume:async()=>{refreshes++;}});await f.controller.flush();
 const before=refreshes;await f.controller.resume();assert.equal(refreshes,before+1);assert(!f.calls.includes('register'));
 f.controller.clearAccount();await f.controller.resume();assert.equal(refreshes,before+1);
});
