import {readFile, writeFile, copyFile, mkdir, rm} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {build} from 'esbuild';

const root=fileURLToPath(new URL('../',import.meta.url));
const repo=path.dirname(root.slice(0,-1));
const output=path.join(root,'www');
let html=await readFile(path.join(repo,'index.html'),'utf8');
const replace=(before,after,count=1)=>{
  if(html.split(before).length-1!==count)throw new Error('Il sito è cambiato: aggiornare l’adattatore Android prima di compilare. Testo: '+before);
  html=html.replaceAll(before,after);
};
replace('https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.49.4/dist/umd/supabase.js','./supabase.js');
replace('<script src="./supabase.js"></script>','<script src="./supabase.js"></script><script src="./native.js"></script>');
replace('new URL(location.href)',"new URL('https://jojinoj.github.io/tennis_club/')",2);
replace('const redirectTo=location.origin+location.pathname;',"const redirectTo='https://jojinoj.github.io/tennis_club/';");
replace("fetch(base+'/events/'","window.TennisNative.calendarFetch(base+'/events/'");
replace('async function disableDevicePush(){','async function disableDevicePush(){if(window.Capacitor?.isNativePlatform())return;');
replace("$('pushSetup').onclick=async()=>{","$('pushSetup').hidden=true;$('pushStatus').textContent='앱 내 알림을 확인할 수 있습니다. 휴대폰 푸시 알림은 준비 중입니다.';$('pushSetup').onclick=async()=>{");
replace('const dictionary={','const dictionary={"앱 내 알림을 확인할 수 있습니다. 휴대폰 푸시 알림은 준비 중입니다.":["Le notifiche sono visibili nell’app. Le notifiche push saranno aggiunte successivamente.","Notifications are available inside the app. Push notifications will be added later."],');
await rm(output,{recursive:true,force:true});
await mkdir(output,{recursive:true});
await writeFile(path.join(output,'index.html'),html);
for(const name of ['icon-192.png','icon-512.png','manifest.webmanifest','push-config.js'])await copyFile(path.join(repo,name),path.join(output,name));
await copyFile(path.join(root,'node_modules/@supabase/supabase-js/dist/umd/supabase.js'),path.join(output,'supabase.js'));
await build({entryPoints:[path.join(root,'src/native.mjs')],outfile:path.join(output,'native.js'),bundle:true,format:'iife',platform:'browser',target:'chrome110',minify:false});
console.log('Versione Android preparata. Il sito pubblico non è stato modificato.');
