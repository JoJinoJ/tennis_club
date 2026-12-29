import {importPKCS8,SignJWT} from 'npm:jose@6.3.1';

export const FIREBASE_PROJECT='tennis-club-16a3f';
let cached:{accessToken:string;expires:number}|null=null;

export async function firebaseAccessToken(raw:string):Promise<string>{
 if(cached&&cached.expires>Date.now()+60000)return cached.accessToken;
 const account=JSON.parse(raw);
 if(account.type!=='service_account'||account.project_id!==FIREBASE_PROJECT||typeof account.client_email!=='string'||typeof account.private_key!=='string')throw new Error('Invalid Firebase server configuration');
 const key=await importPKCS8(account.private_key,'RS256');
 const assertion=await new SignJWT({scope:'https://www.googleapis.com/auth/firebase.messaging'})
  .setProtectedHeader({alg:'RS256'}).setIssuer(account.client_email).setAudience('https://oauth2.googleapis.com/token')
  .setIssuedAt().setExpirationTime('1h').sign(key);
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
  body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion}),signal:AbortSignal.timeout(10000)});
 const data=await response.json();
 if(!response.ok||typeof data.access_token!=='string')throw new Error('Firebase authorization failed');
 cached={accessToken:data.access_token,expires:Date.now()+Math.min(Number(data.expires_in)||3600,3600)*1000};
 return cached.accessToken;
}

export function fcmOutcome(status:number,data:any):{outcome:string;code:string|null}{
 if(status>=200&&status<300)return {outcome:'sent',code:null};
 const code=data?.error?.details?.find((d:any)=>d['@type']==='type.googleapis.com/google.firebase.fcm.v1.FcmError')?.errorCode;
 if(code==='UNREGISTERED')return {outcome:'unregistered',code};
 if(code==='INVALID_ARGUMENT')return {outcome:'drop',code};
 return {outcome:'retry',code:'FCM_HTTP_'+status};
}

export async function sendNative(db:any,raw:string|undefined){
 if(!raw)return {configured:false,sent:0,failed:0};
 // Authorize before claiming, so missing/invalid credentials never consume delivery attempts.
 const accessToken=await firebaseAccessToken(raw);
 const {data,error}=await db.rpc('push_native_claim_v01015',{p_limit:25});
 if(error)throw new Error('Android queue unavailable');
 let sent=0,failed=0,cursor=0;
 await Promise.all(Array.from({length:Math.min(5,data?.length||0)},async()=>{
  while(cursor<data.length){
   const row=data[cursor++];let result={outcome:'retry',code:'NETWORK_ERROR' as string|null};
   try{
    const response=await fetch(`https://fcm.googleapis.com/v1/projects/${FIREBASE_PROJECT}/messages:send`,{
     method:'POST',headers:{Authorization:`Bearer ${accessToken}`,'Content-Type':'application/json'},
     body:JSON.stringify({message:{token:row.token,
      notification:{title:'Tennis Club',body:'새 알림이 있습니다. 앱에서 확인하세요.'},
      data:{event_id:String(row.event_id),recipient_id:row.recipient_id},
      android:{priority:'high',ttl:'3600s',notification:{channel_id:'tennis_matches',icon:'ic_stat_tennis',tag:'tc-'+row.event_id,sound:'default'}}}}),
     signal:AbortSignal.timeout(15000)});
    result=fcmOutcome(response.status,await response.json().catch(()=>({})));
   }catch{/* Retry transient failures without logging tokens, credentials or message contents. */}
   const completed=await db.rpc('push_native_finish_v01015',{p_event_id:row.event_id,p_device_id:row.device_id,p_claim_id:row.claim_id,p_outcome:result.outcome,p_error:result.code});
   if(result.outcome==='sent'&&!completed.error)sent++;else failed++;
  }
 }));
 return {configured:true,sent,failed};
}
