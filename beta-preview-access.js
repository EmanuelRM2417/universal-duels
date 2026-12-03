// Private, guest-only development preview. No player account is granted access.
// The fixed PIN is deliberately a temporary development credential, never sent to assets.
const PIN_DIGEST='ff2c5d680e56fa20fa50cce92e59474a151b2899b0d9f17aea78d6120aa55d7c';
const COOKIE='__Host-ud_preview';
const TTL=8*60*60*1000, WINDOW=15*60*1000;
const TOKEN=/^[0-9a-f]{64}$/;
const hex=bytes=>Array.from(bytes,x=>x.toString(16).padStart(2,'0')).join('');
const digest=async text=>hex(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))));
const json=(data,status=200,headers={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...headers}});
const cookie=(value,clear=false)=>`${COOKIE}=${value}; Path=/; Secure; HttpOnly; SameSite=Strict${clear?'; Max-Age=0':''}`;
const stub=(env,name)=>env.ROOMS.get(env.ROOMS.idFromName(name));
const internal=(target,path,body)=>target.fetch('https://room.internal/preview/'+path,body===undefined?{method:'GET'}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
const tokenFrom=req=>(req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1)||'';
const enabled=env=>String(env?.UD_LIMITED_ACCESS).toLowerCase()==='true';
export async function previewSession(req,env){
 if(!enabled(env)||!env.ROOMS)return null;
 const token=tokenFrom(req);if(!TOKEN.test(token))return null;
 try{const r=await internal(stub(env,'beta-preview-session:'+await digest(token)),'session');return r.ok?await digest(token):null;}catch{return null;}
}
export async function previewRoute(req,env,url,readLimitedJson){
 if(!url.pathname.startsWith('/api/dev-preview/'))return null;
 if(!enabled(env)||!env.ROOMS)return json({error:'No disponible.'},404);
 if(url.pathname==='/api/dev-preview/status'&&req.method==='GET')return json({active:!!await previewSession(req,env)});
 if(req.method!=='POST'||req.headers.get('Origin')!==url.origin)return json({error:'Solicitud no autorizada.'},403);
 if(url.pathname==='/api/dev-preview/exit'){
  const session=await previewSession(req,env);if(session)await internal(stub(env,'beta-preview-session:'+session),'revoke',{});
  return json({ok:true},200,{'Set-Cookie':cookie('',true)});
 }
 if(url.pathname!=='/api/dev-preview/enter')return json({error:'No disponible.'},404);
 let body;try{body=await readLimitedJson(req,256);}catch{return json({error:'Solicitud inválida.'},400);}
 const ip=req.headers.get('CF-Connecting-IP')||'local';
 try{
  const gate=await internal(stub(env,'beta-preview-gate:'+await digest(ip)),'attempt',{});
  if(!gate.ok)return json({error:'Demasiados intentos. Probá más tarde.'},429,{'Retry-After':'900'});
  if(typeof body?.password!=='string'||await digest(body.password)!==PIN_DIGEST)return json({error:'Código incorrecto.'},403);
  const token=hex(crypto.getRandomValues(new Uint8Array(32)));
  const created=await internal(stub(env,'beta-preview-session:'+await digest(token)),'create',{});
  if(!created.ok)return json({error:'No se pudo iniciar la prueba.'},503);
  return json({ok:true},200,{'Set-Cookie':cookie(token)});
 }catch{return json({error:'No se pudo iniciar la prueba.'},503);}
}
// Only accessible through internal Durable Object calls, never directly from HTTP.
export async function handlePreviewDO(room,req){
 const path=new URL(req.url).pathname,now=Date.now(),s=room.storage;
 if(path==='/preview/attempt'&&req.method==='POST'){
  let x=await s.get('preview-attempt');if(!x||x.until<=now)x={count:0,until:now+WINDOW};
  if(x.count>=5)return json({ok:false},429);
  x.count++;await s.put('preview-attempt',x);await s.setAlarm(x.until);return json({ok:true});
 }
 if(path==='/preview/create'&&req.method==='POST'){
  await s.put('preview-session',{expires:now+TTL});await s.setAlarm(now+TTL);return json({ok:true});
 }
 if(path==='/preview/session'&&req.method==='GET'){
  const x=await s.get('preview-session');return x?.expires>now?json({ok:true}):json({ok:false},403);
 }
 if(path==='/preview/revoke'&&req.method==='POST'){await s.delete('preview-session');await s.delete('beta-story-preview-v1');return json({ok:true});}
 return json({error:'No disponible.'},404);
}
export async function previewAlarm(room){
 const s=room.storage;
 for(const [key,field] of [['preview-session','expires'],['preview-attempt','until']]){
  const x=await s.get(key);if(x){if(x[field]<=Date.now()){await s.delete(key);if(key==='preview-session')await s.delete('beta-story-preview-v1');}else await s.setAlarm(x[field]);return true;}
 }
 return false;
}
// Public assets remain the Alpha limited version. Only the validated guest session sees Beta variants.
const variants=new Set(['/index.html','/practice.html','/team-builder.js','/ud-main-menu.css','/ud-main-menu.js','/ud-room-team.js','/ud-team-chooser.css']);
export async function previewAsset(req,env,url,session){
 if(!env.ASSETS)return null;
 let path;try{path=decodeURIComponent(url.pathname);}catch{return json({error:'Ruta inválida.'},400);}
 if(path.split('/').some(p=>p==='..'||p==='.'||p.toLowerCase()==='__alpha')||path.includes('\\')||path.includes('%')||path.includes('//')||/[\x00-\x20\x7f]/.test(path)||path.length>1&&path.endsWith('/'))return json({error:'No disponible.'},404);
 if(path==='/')path='/index.html';
 if(path.toLowerCase()==='/beta-story-menu.js'&&(!session||path!=='/beta-story-menu.js'))return json({error:'No disponible.'},404);
 // Preserve extensionless HTML links with assets html_handling=none.
 if(['/index','/practice','/catalog','/tutorial'].includes(path))path+='.html';
 if([...variants].some(p=>p===path.toLowerCase()&&p!==path))return json({error:'No disponible.'},404);
 const target=new URL(url);target.pathname=!session&&variants.has(path)?'/__alpha'+path:path;
 const headersForAsset=new Headers(req.headers);if(variants.has(path)){headersForAsset.delete('If-None-Match');headersForAsset.delete('If-Modified-Since');}
 const res=await env.ASSETS.fetch(new Request(target,{method:req.method,headers:headersForAsset}));
 if(variants.has(path)||path==='/dev-preview.js'||path==='/beta-story-menu.js'){
  const headers=new Headers(res.headers);headers.set('Cache-Control','private, no-store');headers.set('Vary','Cookie');return new Response(res.body,{status:res.status,statusText:res.statusText,headers});
 }
 return res;
}
