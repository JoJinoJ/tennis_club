import {createClient} from 'npm:@supabase/supabase-js@2.49.4';
import webpush from 'npm:web-push@3.6.7';
import {sendNative} from './fcm.ts';

async function sendWeb(db:any){
 webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!,Deno.env.get('VAPID_PUBLIC_KEY')!,Deno.env.get('VAPID_PRIVATE_KEY')!);
 const {data,error}=await db.rpc('push_pending_v09101');if(error)throw new Error('Web queue unavailable');
 let sent=0,failed=0,cursor=0;
 await Promise.all(Array.from({length:Math.min(10,data?.length||0)},async()=>{
  while(cursor<data.length){const row=data[cursor++];try{
   const u=new URL(row.endpoint);
   if(u.protocol!=='https:'||!['fcm.googleapis.com','web.push.apple.com','updates.push.services.mozilla.com'].includes(u.hostname)||u.port||u.username||u.password)throw Error('Invalid endpoint');
   const claim=await db.from('push_deliveries_v09101').insert({event_id:row.event_id,endpoint:row.endpoint});
   if(claim.error){if(claim.error.code==='23505')continue;throw claim.error;}
   await webpush.sendNotification(row.subscription,JSON.stringify({body:row.body,tag:'tc-'+row.event_id}),{TTL:3600,timeout:10000});sent++;
  }catch(e){if((e as {statusCode?:number}).statusCode===404||(e as {statusCode?:number}).statusCode===410)await db.from('push_devices_v09101').delete().eq('endpoint',row.endpoint);failed++;}}
 }));
 return {sent,failed};
}

Deno.serve(async req=>{
 const secret=Deno.env.get('PUSH_JOB_SECRET');
 if(req.method!=='POST'||!secret||req.headers.get('x-job-secret')!==secret)return new Response('Unauthorized',{status:401});
 const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
 const reminder=await db.rpc('push_reminders_v09101');if(reminder.error)return new Response('Reminder error',{status:500});
 const [web,native]=await Promise.allSettled([sendWeb(db),sendNative(db,Deno.env.get('FIREBASE_SERVICE_ACCOUNT_JSON'))]);
 return Response.json({
  web:web.status==='fulfilled'?web.value:{error:'Web notification processing failed'},
  android:native.status==='fulfilled'?native.value:{error:'Android notification configuration or processing failed'}
 },{status:web.status==='rejected'&&native.status==='rejected'?500:200});
});
