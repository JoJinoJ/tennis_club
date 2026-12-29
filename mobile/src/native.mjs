import {CapacitorHttp} from '@capacitor/core';
import {App} from '@capacitor/app';
import {PushNotifications} from '@capacitor/push-notifications';
import {makeCalendarFetch} from './calendar-http.mjs';
import {createPushController} from './push-controller.mjs';

const push=createPushController(PushNotifications,localStorage);
window.TennisNative={calendarFetch:makeCalendarFetch(options=>CapacitorHttp.request(options)),
 bindPush:context=>push.bind(context),enablePush:()=>push.enable(),disablePush:()=>push.disable(),
 clearPushAccount:()=>push.clearAccount(),testPush:()=>push.test()};
App.addListener('resume',()=>push.resume().catch(()=>{})).catch(()=>{});
document.addEventListener('DOMContentLoaded',()=>{
  const banner=document.createElement('div');
  banner.setAttribute('role','status');
  banner.style.cssText='position:fixed;bottom:0;left:0;right:0;z-index:9999;background:#fff2cf;color:#473b18;padding:12px 16px;text-align:center;font:14px sans-serif';
  const connectivity=()=>{
    const lang=localStorage.getItem('tc_language')||document.documentElement.lang;
    banner.textContent=lang==='it'?'Connessione assente. Riconnettiti per caricare e salvare i dati.':lang==='en'?'No connection. Reconnect to load and save data.':'인터넷 연결이 없습니다. 연결 후 데이터를 불러오고 저장할 수 있습니다.';
    banner.hidden=navigator.onLine;
  };
  document.body.append(banner);connectivity();
  window.addEventListener('online',connectivity);window.addEventListener('offline',connectivity);
  App.addListener('backButton',async()=>{
    if(await window.TennisUI?.goBack())return;
    const setupBack=document.getElementById('ntrpTopBack');if(setupBack){setupBack.click();return;}
    const dialog=document.querySelector('dialog[open]');
    if(dialog){dialog.close();return;}
    App.minimizeApp();
  }).catch(()=>{});
});
