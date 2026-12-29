import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {makeCalendarFetch} from '../src/calendar-http.mjs';

test('calendar requests preserve authentication, JSON and timeout',async()=>{
  let sent;
  const fetch=makeCalendarFetch(async request=>{sent=request;return {status:200,data:{status:'FEASIBLE'}};});
  const result=await fetch('https://tennis-cpsat.onrender.com/events/test/preview',{
    method:'POST',headers:{Authorization:'Bearer test-token','Content-Type':'application/json'},
    body:JSON.stringify({seconds:10,suggestions:true})
  });
  assert.equal(sent.headers.Authorization,'Bearer test-token');
  assert.deepEqual(sent.data,{seconds:10,suggestions:true});
  assert.equal(sent.connectTimeout,120000);assert.equal(sent.readTimeout,120000);
  assert.equal(result.ok,true);assert.deepEqual(await result.json(),{status:'FEASIBLE'});
});
test('authorization failures and malformed responses are not hidden',async()=>{
  const fetch=makeCalendarFetch(async()=>({status:401,data:'{"detail":"Expired"}'}));
  const result=await fetch('https://tennis-cpsat.onrender.com/events/test/preview');
  assert.equal(result.ok,false);assert.equal(result.status,401);assert.equal((await result.json()).detail,'Expired');
  const invalid=await makeCalendarFetch(async()=>({status:502,data:'not JSON'}))('https://tennis-cpsat.onrender.com/');
  await assert.rejects(invalid.json(),SyntaxError);
});
test('invalid scheme and cancelled request do not call the server',async()=>{
  let calls=0;
  const fetch=makeCalendarFetch(async()=>{calls++;return {status:200,data:{}};});
  await assert.rejects(fetch('http://tennis-cpsat.onrender.com/'),/HTTPS/);
  const c=new AbortController();c.abort();
  await assert.rejects(fetch('https://tennis-cpsat.onrender.com/',{signal:c.signal}),{name:'AbortError'});
  assert.equal(calls,0);
});
test('native build bundles the client and retains public invitation and recovery links',async()=>{
  const html=await readFile(new URL('../www/index.html',import.meta.url),'utf8');
  const original=await readFile(new URL('../../index.html',import.meta.url),'utf8');
  assert(!html.includes('cdn.jsdelivr.net'));
  assert(html.includes('window.TennisNative.calendarFetch'));
  assert(original.includes("fetch(base+'/events/'"));
  assert(!html.includes('new URL(location.href)'));
  assert.equal(html.split("new URL('https://jojinoj.github.io/tennis_club/')").length-1,2);
  assert(html.includes("const redirectTo='https://jojinoj.github.io/tennis_club/';"));
  assert(html.includes('window.TennisNative.enablePush()'));
  assert(html.includes('window.TennisNative.disablePush()'));
  assert(html.includes('window.TennisNative.bindPush('));
  assert(html.includes('window.TennisNative.clearPushAccount()'));
  assert(!original.includes("$('pushSetup').hidden=true"));
  for(const [,script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g))if(script.trim())new vm.Script(script);
  new vm.Script(await readFile(new URL('../www/native.js',import.meta.url),'utf8'));
});
test('Android loads bundled assets without a remote webview or cleartext access',async()=>{
  const config=JSON.parse(await readFile(new URL('../capacitor.config.json',import.meta.url),'utf8'));
  assert.equal(config.appId,'io.github.jojinoj.tennisclub');
  assert.equal(config.webDir,'www');assert.equal(config.server.url,undefined);
  assert.equal(config.android.allowMixedContent,false);
  const manifest=await readFile(new URL('../android/app/src/main/AndroidManifest.xml',import.meta.url),'utf8');
  assert(manifest.includes('android:allowBackup="false"'));
  assert(manifest.includes('android:icon="@drawable/tennis_icon"'));
  assert(manifest.includes('firebase_messaging_auto_init_enabled'));
  assert(manifest.includes('@drawable/ic_stat_tennis'));
});
