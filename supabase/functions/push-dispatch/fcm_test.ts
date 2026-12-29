import {fcmOutcome,sendNative} from './fcm.ts';
const assert=(condition:boolean)=>{if(!condition)throw Error('Assertion failed');};
Deno.test('FCM only removes a device for explicit UNREGISTERED errors',()=>{
 assert(fcmOutcome(200,{}).outcome==='sent');
 assert(fcmOutcome(503,{}).outcome==='retry');
 assert(fcmOutcome(401,{}).outcome==='retry');
 assert(fcmOutcome(404,{error:{status:'NOT_FOUND'}}).outcome==='retry');
 const details=[{'@type':'type.googleapis.com/google.firebase.fcm.v1.FcmError',errorCode:'UNREGISTERED'}];
 assert(fcmOutcome(404,{error:{details}}).outcome==='unregistered');
});
Deno.test('missing Firebase secret does not consume any queue entries',async()=>{
 let calls=0;const db={rpc:()=>{calls++;throw Error('Unexpected database access');}};
 const result=await sendNative(db,undefined);assert(result.configured===false&&calls===0);
});
Deno.test('wrong-project credentials fail before queue claims',async()=>{
 let calls=0,failed=false;
 try{await sendNative({rpc:()=>{calls++;}},JSON.stringify({type:'service_account',project_id:'wrong'}));}catch{failed=true;}
 assert(failed&&calls===0);
});
