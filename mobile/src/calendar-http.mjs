// Keep calendar authentication and server-side authorization unchanged.
// Native HTTP avoids relying on the browser-only CORS origin of GitHub Pages.
export function makeCalendarFetch(request){
  return async (url,options={})=>{
    const target=new URL(url);
    if(target.protocol!=='https:')throw new Error('Il calendario richiede HTTPS.');
    if(options.signal?.aborted)throw new DOMException('Richiesta annullata','AbortError');
    const reply=await request({url:target.href,method:options.method||'POST',
      headers:options.headers||{},data:options.body?JSON.parse(options.body):undefined,
      responseType:'json',connectTimeout:120000,readTimeout:120000});
    if(options.signal?.aborted)throw new DOMException('Richiesta annullata','AbortError');
    return {ok:reply.status>=200&&reply.status<300,status:reply.status,
      json:async()=>typeof reply.data==='string'?JSON.parse(reply.data):reply.data};
  };
}
