import {access,copyFile,mkdir,readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

const root=fileURLToPath(new URL('../',import.meta.url));
const cli=path.join(root,'node_modules/@capacitor/cli/bin/capacitor');
const run=(...args)=>{const p=spawnSync(process.execPath,[cli,...args],{cwd:root,stdio:'inherit'});if(p.error)throw p.error;if(p.status!==0)process.exit(p.status||1);};
try{await access(path.join(root,'android/app/build.gradle'));}catch{run('add','android');}
run('sync','android');
const manifest=path.join(root,'android/app/src/main/AndroidManifest.xml');
let xml=await readFile(manifest,'utf8');
xml=xml.replace('android:allowBackup="true"','android:allowBackup="false"')
  .replace('android:icon="@mipmap/ic_launcher"','android:icon="@drawable/tennis_icon"')
  .replace('android:roundIcon="@mipmap/ic_launcher_round"','android:roundIcon="@drawable/tennis_icon"');
await writeFile(manifest,xml);
const drawable=path.join(root,'android/app/src/main/res/drawable');
await mkdir(drawable,{recursive:true});
await copyFile(path.join(root,'www/icon-512.png'),path.join(drawable,'tennis_icon.png'));
console.log('Progetto Android pronto. La prima compilazione Gradle avviene in Android Studio.');
