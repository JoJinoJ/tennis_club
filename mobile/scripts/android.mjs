import {access,copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const cli=path.join(root,'node_modules/@capacitor/cli/bin/capacitor');
const run=(...args)=>{const p=spawnSync(process.execPath,[cli,...args],{cwd:root,stdio:'inherit'});if(p.error)throw p.error;if(p.status!==0)process.exit(p.status||1);};
let firebasePath=path.join(root,'google-services.json');
try{await access(firebasePath);}catch{firebasePath=path.join(root,'android/app/google-services.json');}
let firebase;
try{firebase=JSON.parse(await readFile(firebasePath,'utf8'));}catch{throw Error('Copia il file google-services.json scaricato da Firebase nella cartella mobile, poi riprova.');}
if(firebase.private_key||firebase.project_info?.project_id!=='tennis-club-16a3f'||!firebase.client?.some(c=>c.client_info?.android_client_info?.package_name==='io.github.jojinoj.tennisclub'))throw Error('Il file Firebase non corrisponde al progetto Tennis Club Android.');
try{await access(path.join(root,'android/app/build.gradle'));}catch{run('add','android');}
const firebaseTarget=path.join(root,'android/app/google-services.json');
if(path.resolve(firebasePath)!==path.resolve(firebaseTarget))await copyFile(firebasePath,firebaseTarget);
run('sync','android');
const manifest=path.join(root,'android/app/src/main/AndroidManifest.xml');
let xml=await readFile(manifest,'utf8');
xml=xml.replace('android:allowBackup="true"','android:allowBackup="false"')
  .replace('android:icon="@mipmap/ic_launcher"','android:icon="@drawable/tennis_icon"')
  .replace('android:roundIcon="@mipmap/ic_launcher_round"','android:roundIcon="@drawable/tennis_icon"');
for(const [name,attribute,value] of [
 ['com.google.firebase.messaging.default_notification_icon','resource','@drawable/ic_stat_tennis'],
 ['com.google.firebase.messaging.default_notification_channel_id','value','tennis_matches'],
 ['firebase_messaging_auto_init_enabled','value','false']
])if(!xml.includes('android:name="'+name+'"'))xml=xml.replace('</application>',`<meta-data android:name="${name}" android:${attribute}="${value}" />\n    </application>`);
await writeFile(manifest,xml);
const drawable=path.join(root,'android/app/src/main/res/drawable');
await mkdir(drawable,{recursive:true});
await copyFile(path.join(root,'www/icon-512.png'),path.join(drawable,'tennis_icon.png'));
await copyFile(path.join(root,'src/ic_stat_tennis.xml'),path.join(drawable,'ic_stat_tennis.xml'));
const gradleFile=path.join(root,'android/app/build.gradle');
const version=JSON.parse(await readFile(path.join(root,'package.json'),'utf8')).version;
const gradle=await readFile(gradleFile,'utf8');
await writeFile(gradleFile,gradle.replace(/versionName "[^"]+"/,`versionName "${version}"`));
console.log('Progetto Android pronto. La prima compilazione Gradle avviene in Android Studio.');
