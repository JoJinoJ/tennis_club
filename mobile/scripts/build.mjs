import {readFile, writeFile, copyFile, mkdir, rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {build} from 'esbuild';

const root=fileURLToPath(new URL('../',import.meta.url));
const repo=path.dirname(root.slice(0,-1));
const output=path.join(root,'www');
let html=await readFile(path.join(repo,'index.html'),'utf8');
const appVersion=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version;
const sourceVersion=html.match(/<title>Tennis Club ([\d.]+)/)?.[1];
if(sourceVersion!==appVersion)throw new Error('Aggiorna anche index.html nella cartella principale: versione HTML '+sourceVersion+', versione app '+appVersion+'.');
const replace=(before,after,count=1)=>{
  if(html.split(before).length-1!==count)throw new Error('Il sito è cambiato: aggiornare l’adattatore Android prima di compilare. Testo: '+before);
  html=html.replaceAll(before,after);
};
replace('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js','./supabase.js');
replace('<script src="./supabase.js"></script>','<script src="./supabase.js"></script><script src="./native.js"></script>');
replace('new URL(location.href)',"new URL('https://jojinoj.github.io/tennis_club/')",2);
replace('const redirectTo=location.origin+location.pathname;',"const redirectTo='https://jojinoj.github.io/tennis_club/';");
replace("fetch(base+'/events/'","window.TennisNative.calendarFetch(base+'/events/'");
replace('async function disableDevicePush(){','async function disableDevicePush(){if(window.Capacitor?.isNativePlatform())return window.TennisNative.disablePush();');
replace('expectedUserId=null;notificationItems=[];','expectedUserId=null;window.TennisNative.clearPushAccount();notificationItems=[];');
replace('enterHome(name,user.email);await loadNext();',`enterHome(name,user.email);await loadNext();window.TennisNative.bindPush({userId:user.id,rpc,onReceived:async()=>{await loadNotifications({fresh:true});if(expectedUserId===user.id)notify('새 알림이 있습니다.');},onOpen:async()=>{await loadNotifications({fresh:true});if(expectedUserId===user.id)showNotifications();},onResume:()=>loadNotifications({fresh:true})});`);
const pushStart=html.indexOf("$('pushSetup').onclick=async()=>{");
const pushEnd=html.indexOf(";$('readAll').onclick",pushStart);
if(pushStart<0||pushEnd<pushStart)throw Error('Pannello notifiche non trovato');
html=html.slice(0,pushStart)+`const nativePushAction=async(button,action,success)=>{if(pushOperation)return;pushOperation=true;button.disabled=true;try{await action();if($('pushStatus'))$('pushStatus').textContent=success;}catch(err){if($('pushStatus'))$('pushStatus').textContent=err.message;}finally{pushOperation=false;button.disabled=false;}};
$('pushSetup').onclick=ev=>nativePushAction(ev.currentTarget,()=>window.TennisNative.enablePush(),'휴대폰 알림 등록 완료');
const nativeTest=document.createElement('button');nativeTest.className='secondary form-submit';nativeTest.textContent='테스트 알림 보내기';nativeTest.onclick=ev=>nativePushAction(ev.currentTarget,()=>window.TennisNative.testPush(),'테스트 알림을 요청했습니다. 잠시 기다려 주세요.');
const nativeOff=document.createElement('button');nativeOff.className='text-button form-submit';nativeOff.textContent='이 기기 알림 끄기';nativeOff.onclick=ev=>nativePushAction(ev.currentTarget,()=>window.TennisNative.disablePush(),'이 기기의 알림을 껐습니다.');$('pushStatus').after(nativeTest,nativeOff)`+html.slice(pushEnd);
const labels={
 '테스트 알림 보내기':['Invia notifica di prova','Send test notification'],
 '이 기기 알림 끄기':['Disattiva notifiche su questo dispositivo','Disable notifications on this device'],
 '이 기기의 알림을 껐습니다.':['Notifiche disattivate su questo dispositivo.','Notifications disabled on this device.'],
 '테스트 알림을 요청했습니다. 잠시 기다려 주세요.':['Notifica di prova richiesta. Attendi qualche istante.','Test notification requested. Please wait.'],
 '휴대폰 알림 등록 완료':['Notifiche Android attivate.','Android notifications enabled.'],
 '먼저 휴대폰 알림을 설정해 주세요.':['Attiva prima le notifiche Android.','Enable Android notifications first.'],
 '휴대폰 설정에서 알림을 허용해 주세요.':['Consenti le notifiche nelle impostazioni del telefono.','Allow notifications in phone settings.'],
 '알림 등록에 실패했습니다. 다시 시도해 주세요.':['Registrazione notifiche non riuscita. Riprova.','Notification registration failed. Try again.'],
 '알림 등록 시간이 초과되었습니다. 다시 시도해 주세요.':['Tempo di registrazione scaduto. Riprova.','Notification registration timed out. Try again.'],
 '새 알림이 있습니다.':['Hai una nuova notifica.','You have a new notification.']
};
replace('const dictionary={','const dictionary={'+JSON.stringify(labels).slice(1,-1)+',');
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
await writeFile(path.join(output,'index.html'),html);
for(const name of ['icon-192.png','icon-512.png','manifest.webmanifest','push-config.js'])await copyFile(path.join(repo,name),path.join(output,name));
await copyFile(path.join(root,'node_modules/@supabase/supabase-js/dist/umd/supabase.js'),path.join(output,'supabase.js'));
await build({entryPoints:[path.join(root,'src/native.mjs')],outfile:path.join(output,'native.js'),bundle:true,format:'iife',platform:'browser',target:'chrome110',minify:false});
console.log('Versione Android preparata. Il sito pubblico non è stato modificato.');
