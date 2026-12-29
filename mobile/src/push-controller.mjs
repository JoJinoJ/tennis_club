export function createPushController(plugin,storage,newId=()=>crypto.randomUUID()){
 let account=null,token=null,waiter=null,blocked=false,pendingTap=null,tail=Promise.resolve();
 const deviceKey='tc.nativePushDevice',consentKey='tc.nativePushUser';
 let deviceId=storage.getItem(deviceKey);
 if(!deviceId){deviceId=newId();storage.setItem(deviceKey,deviceId);}
 const serial=work=>{const p=tail.then(work);tail=p.catch(()=>{});return p;};
 const current=c=>{if(!c||account!==c||blocked)throw Error('로그인 계정을 확인해 주세요.');};
 const persist=async(value,c)=>{
  current(c);await c.rpc('push_native_register_v01015',{p_device_id:deviceId,p_token:value});current(c);
 };
 const deliver=notification=>{
  if(account&&notification?.data?.recipient_id===account.userId)Promise.resolve(account.onReceived?.()).catch(()=>{});
 };
 const open=notification=>{
  if(!account){pendingTap=notification;return;}
  if(notification?.data?.recipient_id===account.userId)Promise.resolve(account.onOpen?.()).catch(()=>{});
 };
 const ready=Promise.all([
  plugin.addListener('registration',({value})=>{
   token=value;
   if(waiter){waiter.resolve(value);return;}
   const c=account;
   if(c&&!blocked&&storage.getItem(consentKey)===c.userId)serial(()=>persist(value,c)).catch(()=>{});
  }),
  plugin.addListener('registrationError',()=>waiter?.reject(Error('알림 등록에 실패했습니다. 다시 시도해 주세요.'))),
  plugin.addListener('pushNotificationReceived',deliver),
  plugin.addListener('pushNotificationActionPerformed',event=>open(event.notification))
 ]);
 // Attach a rejection handler before any user interaction; methods still surface failures.
 ready.catch(()=>{});
 const register=async c=>{
  current(c);await ready;current(c);
  await plugin.createChannel({id:'tennis_matches',name:'Tennis Club',description:'경기 일정 및 대회 알림',importance:4,sound:'default',visibility:0});
  const value=await new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>{if(waiter?.reject===fail)waiter=null;reject(Error('알림 등록 시간이 초과되었습니다. 다시 시도해 주세요.'));},30000);
   const finish=fn=>v=>{clearTimeout(timer);waiter=null;fn(v);};
   const fail=finish(reject);waiter={resolve:finish(resolve),reject:fail};
   Promise.resolve(plugin.register()).catch(()=>fail(Error('알림 등록에 실패했습니다. 다시 시도해 주세요.')));
  });
  current(c);await persist(value,c);storage.setItem(consentKey,c.userId);
 };
 const enable=()=>serial(async()=>{
  const c=account;current(c);await ready;
  let permission=await plugin.checkPermissions();
  if(permission.receive!=='granted')permission=await plugin.requestPermissions();
  current(c);if(permission.receive!=='granted')throw Error('휴대폰 설정에서 알림을 허용해 주세요.');
  await register(c);
 });
 const disable=()=>{
  blocked=true;
  return serial(async()=>{
   try{
    if(account)await account.rpc('push_native_unregister_v01015',{p_device_id:deviceId});
    storage.removeItem(consentKey);token=null;
    await plugin.unregister().catch(()=>{});
    await plugin.removeAllDeliveredNotifications().catch(()=>{});
   }finally{blocked=false;}
  });
 };
 const resume=()=>serial(async()=>{
  const c=account;
  if(!c||blocked)return;
  await c.onResume?.();current(c);
  if(storage.getItem(consentKey)!==c.userId)return;
  const permission=await plugin.checkPermissions();current(c);
  if(permission.receive==='granted')await register(c);
  else{await c.rpc('push_native_unregister_v01015',{p_device_id:deviceId});storage.removeItem(consentKey);}
 });
 return {
  enable,disable,resume,
  bind(c){account=c;blocked=false;token=null;const tap=pendingTap;pendingTap=null;if(tap)open(tap);resume().catch(()=>{});},
  clearAccount(){account=null;pendingTap=null;token=null;},
  async test(){const c=account;current(c);if(storage.getItem(consentKey)!==c.userId)throw Error('먼저 휴대폰 알림을 설정해 주세요.');await c.rpc('push_native_test_v01015');},
  async flush(){await ready;await tail;}
 };
}
