/* Google Identity Services authentication. Uses published-content KV with isolated
 * auth-v1: prefixes during Alpha; migrate to D1/account-specific storage before scaling.
 * No OAuth secrets, ID tokens or session IDs are exposed through public responses. */
import {notifyMonitor} from './monitoring.js';
const j=(data,status=200,extra={})=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff',...extra}});
// Production explicitly enables this in wrangler.toml. Never infer access from the client.
export const limitedAccess=env=>['true','1'].includes(String(env?.UD_LIMITED_ACCESS||'').trim().toLowerCase());
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),v=>alphabet[v%alphabet.length]).join('');
const readCookie=req=>{const text=req.headers.get('Cookie')||'';return text.split(';').map(x=>x.trim()).find(x=>x.startsWith('ud_session='))?.slice(11)||''};
const base64url=x=>Uint8Array.from(atob(x.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-x.length%4)%4)),c=>c.charCodeAt(0));
let jwksCache=null,jwksExpiry=0;
async function googleKeys(){
 if(jwksCache&&Date.now()<jwksExpiry)return jwksCache;
 const response=await fetch('https://www.googleapis.com/oauth2/v3/certs');if(!response.ok)throw Error('Certificados de Google no disponibles.');
 const data=await response.json();if(!Array.isArray(data.keys))throw Error('Respuesta de certificados inválida.');
 jwksCache=data.keys;jwksExpiry=Date.now()+Math.min(3600,Math.max(60,Number(response.headers.get('Cache-Control')?.match(/max-age=(\d+)/)?.[1])||600))*1000;
 return jwksCache;
}
export async function verifyGoogleCredential(jwt,clientId,keys=undefined){
 if(typeof jwt!=='string'||jwt.length>12000||!clientId)throw Error('Token o Client ID inválido.');
 const bits=jwt.split('.');if(bits.length!==3)throw Error('JWT inválido.');
 let head,body;try{head=JSON.parse(new TextDecoder().decode(base64url(bits[0])));body=JSON.parse(new TextDecoder().decode(base64url(bits[1])));}catch{throw Error('JWT ilegible.');}
 if(head.alg!=='RS256'||!head.kid||!body?.sub||body.aud!==clientId||!['accounts.google.com','https://accounts.google.com'].includes(body.iss)||!Number.isFinite(body.exp)||body.exp<=Date.now()/1000||!Number.isFinite(body.iat)||body.iat>Date.now()/1000+60)throw Error('Credencial de Google inválida.');
 const jwk=(keys||await googleKeys()).find(k=>k.kid===head.kid&&k.kty==='RSA'&&(!k.use||k.use==='sig'));if(!jwk)throw Error('No se encontró la clave de firma Google.');
 const key=await crypto.subtle.importKey('jwk',jwk,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['verify']);
 if(!await crypto.subtle.verify('RSASSA-PKCS1-v1_5',key,base64url(bits[2]),new TextEncoder().encode(bits.slice(0,2).join('.'))))throw Error('Firma de Google inválida.');
 return {sub:String(body.sub),name:String(body.name||'Jugador').slice(0,80)};
}
const profile=u=>({id:u.publicId||null,nick:u.nick||u.name,name:u.name,tutorialComplete:!!u.tutorialComplete});
const accountCategories=['total','casual','salas','singles','doubles','casualSingles','casualDoubles','salasSingles','salasDoubles'];
const blankStats=()=>Object.fromEntries(accountCategories.map(k=>[k,{played:0,wins:0,losses:0,draws:0,damageDealt:0,damageReceived:0,defeated:0}]));
function uniquePublicId(){
 const chars='abcdefghijklmnopqrstuvwxyz',digits='0123456789',pick=pool=>pool[crypto.getRandomValues(new Uint32Array(1))[0]%pool.length];
 const result=[...Array.from({length:4},()=>pick(chars)),...Array.from({length:4},()=>pick(digits))];
 for(let i=result.length-1;i>0;i--){const j=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[result[i],result[j]]=[result[j],result[i]];}
 return result.join('');
}
async function allocatePublicId(env,owner){
 for(let attempt=0;attempt<25;attempt++){
  const id=uniquePublicId(),key='auth-v1:public-id:'+id;
  if(await store(env).get(key))continue;
  await store(env).put(key,owner);
  return id;
 }
 throw Error('No fue posible asignar un ID libre.');
}
export async function authenticatedAccount(req,env){return (await current(req,env))?.account||null;}
// Production statistics are serialized by an account-scoped instance of the
// already configured ROOMS Durable Object. Legacy KV aggregates remain a
// read-only migration baseline until the first account event is committed.
export async function accountStats(env,sub){
 const legacy=await store(env).get('auth-v1:stats:'+sub,'json')||blankStats();
 if(!env.ROOMS)return legacy; // Minimal local tests without DO bindings.
 const stub=env.ROOMS.get(env.ROOMS.idFromName('account-stats:'+sub));
 const response=await stub.fetch('https://room.internal/account-stats/read');
 if(!response.ok)throw Error('No se pudieron consultar las estadísticas.');
 const value=await response.json();return value.stats||legacy;
}
export function addMatchStats(stats,entry){
 const kind=entry.kind==='casual'?'casual':'salas',mode=entry.mode==='doubles'?'doubles':'singles';
 const outcome=['win','loss','draw'].includes(entry.outcome)?entry.outcome:'draw';
 const count=x=>Math.max(0,Math.min(1_000_000_000,Math.floor(Number(x)||0)));
 const updated=structuredClone(stats||blankStats());
 for(const group of ['total',kind,mode,kind+(mode==='doubles'?'Doubles':'Singles')]){
  const value=updated[group]||(updated[group]=blankStats()[group]);
  value.played++;if(outcome==='win')value.wins++;else if(outcome==='loss')value.losses++;else value.draws++;
  value.damageDealt+=count(entry.damageDealt);value.damageReceived+=count(entry.damageReceived);
  value.defeated+=count(entry.defeated);
 }
 return updated;
}
export async function recordAccountMatch(env,sub,matchKey,entry={}){
 if(limitedAccess(env)||!sub||!store(env)||!/^[-a-z0-9:_]{1,120}$/i.test(matchKey))return false;
 if(!await store(env).get('auth-v1:account:'+sub))return false;
 if(env.ROOMS){
  // Already-counted Alpha KV events remain idempotent during migration.
  if(await store(env).get('auth-v1:match:'+sub+':'+matchKey))return false;
  const stub=env.ROOMS.get(env.ROOMS.idFromName('account-stats:'+sub));
  const legacy=await store(env).get('auth-v1:stats:'+sub,'json')||blankStats();
  const response=await stub.fetch('https://room.internal/account-stats/record',{
   method:'POST',headers:{'Content-Type':'application/json'},
   body:JSON.stringify({matchKey,entry,legacy})
  });
  if(!response.ok)throw Error('No fue posible registrar el resultado de la partida.');
  const data=await response.json();if(data.recorded){const a=await store(env).get('auth-v1:account:'+sub,'json');await profileChanged(env,a?.publicId);}return !!data.recorded;
 }
 // Development-only fallback. Production requires the existing ROOMS binding
 // for atomic, durable and idempotent per-account statistics.
 const eventKey='auth-v1:match:'+sub+':'+matchKey;
 if(await store(env).get(eventKey))return false;
 const key='auth-v1:stats:'+sub,old=await store(env).get(key,'json')||blankStats();
 await store(env).put(key,JSON.stringify(addMatchStats(old,entry)));
 await store(env).put(eventKey,'1');const a=await store(env).get('auth-v1:account:'+sub,'json');await profileChanged(env,a?.publicId);return true;
}

const sessionCookie=(value,maxAge)=>`ud_session=${value}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=${maxAge}`;
const sameOrigin=(req,url)=>req.headers.get('Origin')===url.origin;
const store=env=>env.PUBLIC_CONTENT;
async function profileChanged(env,publicId){if(publicId)try{await notifyMonitor(env,{type:'profile',publicId});}catch{/* monitoring must not block accounts */}}
export function normalizeTeams(input){
 if(!Array.isArray(input)||input.length>8)throw Error('Máximo 5 equipos normales y 3 rápidos por cuenta.');
 const normal=input.filter(t=>t?.format!=='quick'),quick=input.filter(t=>t?.format==='quick');
 if(normal.length>5||quick.length>3)throw Error('Máximo 5 equipos normales y 3 rápidos por cuenta.');
 const used=new Set();
 return input.map(item=>{
  const name=String(item?.name||'').trim();
  if(!name||name.length>36||/[<>\x00-\x1f]/.test(name)||used.has(name.toLowerCase()))throw Error('Nombre de equipo inválido o repetido.');
  used.add(name.toLowerCase());
  const format=item?.format??'normal';if(!['normal','quick'].includes(format))throw Error('Formato de equipo inválido.');
  const characterLimit=format==='quick'?4:8,itemLimit=format==='quick'?3:3;
  const ids=item?.ids;
  if(!Array.isArray(ids)||ids.length>characterLimit||ids.some(id=>id!==null&&(typeof id!=='string'||!/^[-a-z0-9]{1,70}$/.test(id))))throw Error('Personajes del equipo inválidos.');
  const realIds=ids.filter(Boolean);
  if(new Set(realIds).size!==realIds.length)throw Error('No se pueden repetir personajes.');
  const items=item?.items||[];
  if(!Array.isArray(items)||items.length>itemLimit||items.some(id=>id!==null&&(typeof id!=='string'||!/^[-a-z0-9]{1,70}$/.test(id))))throw Error('Consumibles del equipo inválidos.');
  const realItems=items.filter(Boolean);
  if(new Set(realItems).size!==realItems.length)throw Error('No se pueden repetir consumibles.');
  if(!realIds.length&&!realItems.length)throw Error('No se pueden guardar equipos completamente vacíos.');
  return {name,ids,...(item.items!==undefined?{items}: {}),...(item.format!==undefined?{format}: {})};
 });
}
async function current(req,env){if(limitedAccess(env))return null;const sid=readCookie(req);if(!/^[A-Za-z0-9_-]{32}$/.test(sid)||!store(env))return null;const session=await store(env).get('auth-v1:session:'+sid,'json');if(!session?.id)return null;const account=await store(env).get('auth-v1:account:'+session.id,'json');return account?{account,sid}:null;}
export async function authRoute(req,env,url){
 if(!url.pathname.startsWith('/api/auth/'))return null;
 if(limitedAccess(env)){
  if(req.method==='GET'&&url.pathname==='/api/auth/config')return j({ok:true,googleClientId:'',configured:false,limitedAccess:true});
  if(req.method==='GET'&&url.pathname==='/api/auth/me')return j({ok:true,user:null,limitedAccess:true});
  return j({error:'Las cuentas están temporalmente deshabilitadas.',code:'LIMITED_ACCESS'},503);
 }
 if(req.method==='GET'&&url.pathname==='/api/auth/config')return j({ok:true,googleClientId:env.GOOGLE_CLIENT_ID||'',configured:!!env.GOOGLE_CLIENT_ID});
 if(req.method==='GET'&&url.pathname==='/api/auth/stats'){
  const data=await current(req,env);if(!data)return j({error:'Iniciá sesión con Google para consultar estadísticas.'},401);
  const stats=await accountStats(env,data.account.id);
  return j({ok:true,user:profile(data.account),stats});
 }
 if(req.method==='GET'&&url.pathname==='/api/auth/teams'){
  const data=await current(req,env);if(!data)return j({error:'No hay sesión Google.'},401);
  return j({ok:true,teams:await store(env).get('auth-v1:teams:'+data.account.id,'json')||[]});
 }
 if(req.method==='GET'&&url.pathname==='/api/auth/me'){
  const data=await current(req,env);return j({ok:true,user:data?profile(data.account):null});
 }
 if(req.method!=='POST'||!sameOrigin(req,url))return j({error:'Método u origen no autorizado.'},403);
 if(url.pathname==='/api/auth/google'){
  if(!store(env)||!env.GOOGLE_CLIENT_ID)return j({error:'Google Login todavía no está configurado en el Worker.'},503);
  if(Number(req.headers.get('Content-Length'))>16000)return j({error:'Solicitud demasiado grande.'},413);
  let data;try{data=await req.json();}catch{return j({error:'JSON inválido.'},400);}
  let verified;try{verified=await verifyGoogleCredential(data?.credential,env.GOOGLE_CLIENT_ID);}catch(e){return j({error:e.message},401);}
  const key='auth-v1:account:'+verified.sub,prior=await store(env).get(key,'json');
  const account={id:verified.sub,publicId:prior?.publicId||await allocatePublicId(env,verified.sub),nick:prior?.nick||verified.name,
    name:verified.name,createdAt:prior?.createdAt||new Date().toISOString(),tutorialComplete:!!prior?.tutorialComplete};
  await store(env).put(key,JSON.stringify(account));await profileChanged(env,account.publicId);
  const sid=token();await store(env).put('auth-v1:session:'+sid,JSON.stringify({id:account.id}),{expirationTtl:60*60*24*30});
  return j({ok:true,user:profile(account)},200,{'Set-Cookie':sessionCookie(sid,60*60*24*30)});
 }
 if(url.pathname==='/api/auth/nick'){
  const user=await current(req,env);if(!user)return j({error:'No hay sesión Google.'},401);
  let payload;try{payload=await req.json();}catch{return j({error:'JSON inválido.'},400);}
  const nick=String(payload?.nick||'').trim();
  if(!/^[\p{L}\p{N} _-]{3,20}$/u.test(nick))return j({error:'El nick debe tener entre 3 y 20 caracteres; solo letras, números, espacios, guiones o guiones bajos.'},400);
  const updated={...user.account,nick};await store(env).put('auth-v1:account:'+updated.id,JSON.stringify(updated));await profileChanged(env,updated.publicId);return j({ok:true,user:profile(updated)});
 }
 if(url.pathname==='/api/auth/teams'){
  const user=await current(req,env);if(!user)return j({error:'No hay sesión Google.'},401);
  if(Number(req.headers.get('Content-Length')||0)>16000)return j({error:'Equipos demasiado grandes.'},413);
  let data;try{data=await req.json();}catch{return j({error:'JSON inválido.'},400);}
  let teams;try{teams=normalizeTeams(data?.teams);}catch(e){return j({error:e.message},400);}
  await store(env).put('auth-v1:teams:'+user.account.id,JSON.stringify(teams));await profileChanged(env,user.account.publicId);
  return j({ok:true,teams});
 }
 if(url.pathname==='/api/auth/logout'){
  const sid=readCookie(req);if(/^[A-Za-z0-9_-]{32}$/.test(sid)&&store(env))await store(env).delete('auth-v1:session:'+sid);
  return j({ok:true},200,{'Set-Cookie':sessionCookie('',0)});
 }
 if(url.pathname==='/api/auth/tutorial-complete'){
  const user=await current(req,env);if(!user)return j({error:'No hay sesión Google.'},401);
  const updated={...user.account,tutorialComplete:true};await store(env).put('auth-v1:account:'+updated.id,JSON.stringify(updated));
  return j({ok:true,user:profile(updated)});
 }
 return j({error:'Ruta de autenticación desconocida.'},404);
}
