import {handleStoryDO} from './beta-story-runtime.js';
import {previewRoute,previewSession,previewAsset,handlePreviewDO,previewAlarm} from './beta-preview-access.js';
import {createPractice as alphaCreatePractice,advancePractice as alphaAdvancePractice} from './alpha-practice-session.js';
import {handleProgressionDO} from './beta-progression-store.js';
import {betaAssetsPublic} from './beta-assets-public.js';
import {authRoute, authenticatedAccount,recordAccountMatch,addMatchStats} from "./auth.js";
import { simulate, normalizeMoveTarget } from "./battle-engine.js";
import {createPractice,advancePractice,publicPractice,PRACTICE_TTL} from "./practice-session.js";
import {notifyMonitor,reportMatch,handleMonitorDO,monitorSnapshot} from "./monitoring.js";
import {accountStats} from "./auth.js";

// Time is per acting character; Singles 60/15s, Doubles 120/30s.
export const ACTION_MS=60_000, REPLACEMENT_MS=15_000;
export const actionLimit=mode=>ACTION_MS*(mode==='doubles'?2:1);
export const replacementLimit=(mode,requiredCount=1)=>REPLACEMENT_MS*Math.max(1,Math.min(mode==='doubles'?2:1,requiredCount));
// Reservar la reproducción de los mensajes antes de iniciar el reloj de selección. Calculado en el servidor, nunca por el cliente.
export const narrationAllowanceMs=logs=>Math.min(150_000,Math.max(0,(Array.isArray(logs)?logs.length:0)*2500));
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type"};
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...cors,"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const TYPES=new Set(["fuego","planta","roca","hielo","rayo","metal","guerra","mente","encanto","espectro","divinidad","luz","oscuridad","viento","dragon","agua","veneno","tecnologia","agilidad","valor"]),ID=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export async function loadPublishedContent(env){if(!env.PUBLIC_CONTENT)throw Error("Contenido público no conectado.");const published=await env.PUBLIC_CONTENT.get("public-v1:current","json");if(!published?.revision||!published?.catalog||!published?.chart)throw Error("No hay un parche público cargado. Cargalo desde el editor privado.");return published;}
async function snapshot(env,revision){if(!env.PUBLIC_CONTENT)throw Error("Contenido público no conectado.");if(revision){if(!/^[a-z0-9-]{1,80}$/.test(revision))throw Error("Revisión inválida.");const frozen=await env.PUBLIC_CONTENT.get(`public-runtime:snapshot:${revision}`,"json");if(frozen)return frozen;const publishedRevision=await env.PUBLIC_CONTENT.get(`public-v1:snapshot:${revision}`,"json");if(publishedRevision)return publishedRevision;}const published=await loadPublishedContent(env);if(revision&&published.revision!==revision)throw Error("La revisión de esta batalla ya no está disponible.");return published;}
async function freezeSnapshot(env,s){
  // Publishing already stores immutable snapshots. Avoid one KV write per new match.
  const key=`public-runtime:snapshot:${s.revision}`;
  if(await env.PUBLIC_CONTENT.get(key))return;
  if(await env.PUBLIC_CONTENT.get(`public-v1:snapshot:${s.revision}`))return;
  await env.PUBLIC_CONTENT.put(key,JSON.stringify(s),{expirationTtl:2592000});
}
export function completedOutcome(result){
  const leftAlive=Array.isArray(result?.leftTeam)&&result.leftTeam.some(u=>u.hp>0);
  const rightAlive=Array.isArray(result?.rightTeam)&&result.rightTeam.some(u=>u.hp>0);
  if(!leftAlive&&!rightAlive)return {finished:true,winner:null,reason:'double_ko'};
  if(!leftAlive)return {finished:true,winner:'guest',reason:'ko'};
  if(!rightAlive)return {finished:true,winner:'host',reason:'ko'};
  return {finished:false,winner:null,reason:null};
}
function publicCatalog(s){return{ok:true,version:s.version,revision:s.revision,publishedAt:s.publishedAt,types:s.types,chart:s.chart,catalog:s.catalog,uiLayout:s.uiLayout||{},idleGifs:Object.keys(s.assets?.idleGifs||{}),neutralSceneImageId:s.assets?.environment?.['scenarios/ud-neutral-default']?'ud-neutral-default':null};}
function fixedCatalogResponse(s){const res=json(publicCatalog(s));res.headers.set('Cache-Control','public, max-age=31536000, immutable');return res;}
// Stop reading oversized bodies before JSON parsing; Content-Length is optional
// and may be absent or inaccurate for streamed requests.
async function readLimitedJson(request,maxBytes,{allowEmpty=false}={}){
  const advertised=Number(request.headers.get('content-length')||0);
  const tooLarge=()=>Object.assign(new Error('Solicitud demasiado grande.'),{status:413});
  if(advertised>maxBytes)throw tooLarge();
  if(!request.body){if(allowEmpty)return {};throw Error('Se requiere un cuerpo JSON.');}
  const reader=request.body.getReader(),chunks=[];let size=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;
      size+=value.byteLength;if(size>maxBytes){await reader.cancel().catch(()=>{});throw tooLarge();}
      chunks.push(value);
    }
  }finally{reader.releaseLock();}
  if(!size){if(allowEmpty)return {};throw Error('Se requiere un cuerpo JSON.');}
  const bytes=new Uint8Array(size);let offset=0;
  for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength;}
  return JSON.parse(new TextDecoder().decode(bytes));
}
function cleanName(v){const n=String(v||"Jugador").trim().replace(/[<>\u0000-\u001f]/g,"").slice(0,20);return n||"Jugador";}
function makeCode(){const chars="ABCDEFGHJKLMNPQRSTUVWXYZ23456789",bytes=new Uint8Array(6);crypto.getRandomValues(bytes);return[...bytes].map(x=>chars[x%chars.length]).join("");}
function randomTeam(catalog){const ids=Object.keys(catalog.entities||{});if(ids.length<8)throw Error("Se necesitan al menos 8 personajes publicados para Random Team.");for(let i=ids.length-1;i>0;i--){const b=new Uint32Array(1);crypto.getRandomValues(b);const j=b[0]%(i+1);[ids[i],ids[j]]=[ids[j],ids[i]];}return ids.slice(0,8);}
function compactResult(r){return{mode:r.mode,rounds:r.rounds,winner:r.winner,left:r.left,right:r.right,leftActive:r.leftActive,rightActive:r.rightActive,leftActiveIndexes:r.leftActiveIndexes,rightActiveIndexes:r.rightActiveIndexes,leftTeam:r.leftTeam,rightTeam:r.rightTeam,needsReplacement:r.needsReplacement,forcedSwitches:r.forcedSwitches,matchStats:r.matchStats,weather:r.weather,field:r.field,scenario:r.scenario,weatherTurns:r.weatherTurns,fieldTurns:r.fieldTurns,scenarioTurns:r.scenarioTurns,items:r.items,usedItems:r.usedItems};}

async function allowCreation(request,env,kind){
  // Enforce an abuse ceiling, not a gameplay limit. Normal players only have one
  // pending Practice and can start another immediately after the previous ends.
  const address=request.headers.get('CF-Connecting-IP');
  if(!address||!env.ROOMS)return true; // Local tests / development without CF headers.
  const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(address));
  const hash=Array.from(new Uint8Array(digest)).slice(0,16).map(n=>n.toString(16).padStart(2,'0')).join('');
  const gate=env.ROOMS.get(env.ROOMS.idFromName('security-gate:'+hash));
  const response=await gate.fetch('https://room.internal/creation-gate',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({kind})});
  return response.ok;
}
async function previewProgressRequest(env,session,path,body){
 const stub=env.ROOMS.get(env.ROOMS.idFromName('beta-preview-session:'+session));
 const response=await stub.fetch('https://room.internal/beta-story/'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
 const data=await response.json();if(!response.ok)throw Error(data.error||'Progresión no disponible.');return data;
}
async function commitPreviewPractice(env,p){
 if(!p.previewSession||!p.previewEpoch||p.status!=='finished'||p.outcome==='surrender'||p.progressCommitted)return;
 const stats=p.lastState?.matchStats?.[0]||{};
 const receipt=await previewProgressRequest(env,p.previewSession,'internal-match',{epoch:p.previewEpoch,eventId:'practice:'+p.matchKey,entry:{kind:'practice',format:p.format,mode:p.mode,outcome:p.outcome==='victory'?'win':p.outcome==='draw'?'draw':'loss',damage:stats.damageDealt,defeated:stats.defeated,itemsUsed:p.lastState?.usedItems?.left?.length||0}});p.earnedMass=receipt.result?.earnedMass||0;p.progressCommitted=true;
}
export default{async fetch(request,env){const url=new URL(request.url);if(request.method==="OPTIONS")return new Response(null,{headers:cors});const devRoute=await previewRoute(request,env,url,readLimitedJson);if(devRoute)return devRoute;const devSession=await previewSession(request,env);const auth=await authRoute(request,env,url);if(auth)return auth;if(url.pathname==="/health"){try{const s=await loadPublishedContent(env);return json({ok:true,service:"Universal Duels",version:"1.0.0-alpha",revision:s.revision,source:"manual-public-patch"});}catch(e){return json({ok:false,service:"Universal Duels",version:"1.0.0-alpha",error:e.message},503);}}
  if(url.pathname.startsWith('/api/beta-story/')){
    if(!devSession)return json({error:'No disponible.'},404);
    if(!['GET','POST'].includes(request.method)||request.method==='POST'&&request.headers.get('Origin')!==url.origin)return json({error:'Solicitud no autorizada.'},403);
    const path=url.pathname.slice('/api'.length);
    if(!['/beta-story/read','/beta-story/start','/beta-story/action','/beta-story/choose','/beta-story/reset','/beta-story/acknowledge','/beta-story/invoke','/beta-story/save-teams','/beta-story/claim'].includes(path))return json({error:'No disponible.'},404);
    const stub=env.ROOMS.get(env.ROOMS.idFromName('beta-preview-session:'+devSession));
    return stub.fetch(new Request('https://room.internal'+path,request));
  }
  // Fondos del menú administrados desde el Editor: lista activa en KV y PNG en R2.
  // No dependen de los parches del catálogo ni de una lista fija en el frontend.
  if(url.pathname==='/api/beta-assets'||url.pathname.startsWith('/api/beta-assets/'))return devSession?betaAssetsPublic(request,env,url):json({error:'No disponible.'},404);
  if(devSession&&url.pathname==='/api/monitor/ping')return json({ok:true});
  if(url.pathname==='/api/menu-scenes'&&request.method==='GET'){
    if(!env.PUBLIC_CONTENT)return json({error:'Contenido no conectado.'},503);
    const manifest=await env.PUBLIC_CONTENT.get('public-v1:menu-scenes','json');
    const scenes=(manifest?.scenes||[]).filter(x=>x?.enabled===true&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x.id||'')&&typeof x.key==='string'&&x.key.startsWith('menu-scenes/images/')).map(x=>({id:x.id,name:String(x.name||'').slice(0,70),url:'/api/menu-scenes/'+x.id+'?v='+encodeURIComponent(manifest.revision||'0')}));
    const res=json({ok:true,scenes});res.headers.set('Cache-Control','no-store');return res;
  }
  const menuSceneImage=url.pathname.match(/^\/api\/menu-scenes\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if(menuSceneImage&&request.method==='GET'){
    if(!env.PUBLIC_CONTENT||!env.PUBLIC_SPRITES)return json({error:'Fondos no conectados.'},503);
    const manifest=await env.PUBLIC_CONTENT.get('public-v1:menu-scenes','json'),entry=(manifest?.scenes||[]).find(x=>x?.id===menuSceneImage[1]&&x.enabled===true);
    if(!entry||!entry.key?.startsWith('menu-scenes/images/'))return json({error:'Fondo no publicado.'},404);
    const asset=await env.PUBLIC_SPRITES.get(entry.key);
    return asset?new Response(asset.body,{headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'}}):json({error:'Imagen no encontrada.'},404);
  }
  // Monitoring admin API is disabled unless a strong secret is set on both Workers.
  if(url.pathname.startsWith('/api/internal-monitor/')){
    const secret=env.UD_MONITOR_SECRET;
    if(typeof secret!=='string'||secret.length<32||request.headers.get('X-UD-Monitor-Secret')!==secret)return json({error:'No autorizado.'},403);
    if(!env.ROOMS||!env.PUBLIC_CONTENT)return json({error:'Monitoreo no configurado.'},503);
    const sub=url.pathname.slice('/api/internal-monitor/'.length),hub=env.ROOMS.get(env.ROOMS.idFromName('ud-monitor:v1'));
    if(sub==='ws'&&request.method==='GET')return hub.fetch(new Request('https://room.internal/monitor/ws',request));
    if(sub==='summary'&&request.method==='GET')return hub.fetch('https://room.internal/monitor/snapshot');
    if(sub==='profiles'&&request.method==='GET'){
      const cursor=url.searchParams.get('cursor')||undefined,q=String(url.searchParams.get('q')||'').trim().toLocaleLowerCase('es').slice(0,70);
      if(cursor&&cursor.length>1024)return json({error:'Cursor inválido.'},400);
      const profiles=[];let next=cursor||undefined,complete=false;
      // Search is across server-side account records, not just previously loaded rows.
      // Batch calls and paginate to bound KV read costs for larger populations.
      for(let pageNumber=0;pageNumber<5&&!complete&&profiles.length<50;pageNumber++){
        const page=await env.PUBLIC_CONTENT.list({prefix:'auth-v1:account:',limit:100,...(next?{cursor:next}:{})});
        const accounts=await Promise.all(page.keys.map(async k=>await env.PUBLIC_CONTENT.get(k.name,'json')));
        for(const a of accounts){if(a?.publicId&&(!q||a.publicId.includes(q)||String(a.nick||a.name||'').toLocaleLowerCase('es').includes(q))){profiles.push({id:a.publicId,nick:a.nick||a.name,createdAt:a.createdAt||null});}}
        complete=page.list_complete;next=complete?undefined:page.cursor;
      }
      return json({ok:true,profiles,nextCursor:complete?null:next||null});
    }
    const detail=sub.match(/^profile\/([a-z0-9]{8})$/);
    if(detail&&request.method==='GET'){
      const id=detail[1],subId=await env.PUBLIC_CONTENT.get('auth-v1:public-id:'+id);
      if(!subId)return json({error:'Perfil no encontrado.'},404);
      const a=await env.PUBLIC_CONTENT.get('auth-v1:account:'+subId,'json');
      if(!a||a.publicId!==id)return json({error:'Perfil no encontrado.'},404);
      const [stats,teams,published]=await Promise.all([accountStats(env,subId),env.PUBLIC_CONTENT.get('auth-v1:teams:'+subId,'json'),env.PUBLIC_CONTENT.get('public-v1:current','json')]);
      const savedTeams=Array.isArray(teams)?teams.map(t=>({name:t.name,ids:t.ids,members:(t.ids||[]).map(id=>({id,name:published?.catalog?.entities?.[id]?.name||id}))})):[];
      return json({ok:true,profile:{id:a.publicId,nick:a.nick||a.name,createdAt:a.createdAt||null,tutorialComplete:!!a.tutorialComplete,stats,teams:savedTeams}});
    }
    return json({error:'Ruta no encontrada.'},404);
  }
  if(url.pathname==='/api/monitor/ping'&&request.method==='POST'){
    try{
      const body=await readLimitedJson(request,512);
      const account=await authenticatedAccount(request,env);
      await notifyMonitor(env,{type:'presence',tabId:body.tabId,page:body.page,pageview:body.pageview,account:account?.publicId||null});
      return json({ok:true});
    }catch(e){return json({error:String(e.message||e)},400);}
  }
  if(url.pathname==="/api/catalog"&&request.method==="GET"){try{return json(publicCatalog(await snapshot(env)));}catch(e){return json({error:e.message},503);}}
  const catMatch=url.pathname.match(/^\/api\/catalog\/([a-z0-9-]{1,80})$/i);if(catMatch&&request.method==="GET"){try{return fixedCatalogResponse(await snapshot(env,catMatch[1]));}catch(e){return json({error:e.message},404);}}
  const tutorialImage=url.pathname.match(/^\/api\/tutorial-images\/([a-z0-9-]{1,60})$/);
  if(tutorialImage&&request.method==='GET'){
    if(!env.PUBLIC_SPRITES)return json({error:'R2 no conectado.'},503);
    try{const snap=await snapshot(env,url.searchParams.get('revision')||undefined),id=tutorialImage[1];
      if(!Object.values(snap.catalog?.tutorial||{}).some(e=>e?.definition?.imageId===id))return json({error:'Imagen no publicada.'},404);
      const path=snap.assets?.tutorialImages?.[id];if(!path)return json({error:'Imagen no publicada.'},404);
      const object=await env.PUBLIC_SPRITES.get(path);
      return object?new Response(object.body,{headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'}}):json({error:'Imagen no encontrada.'},404);
    }catch(e){return json({error:String(e.message||e)},404);}
  }
  const environmentMatch=url.pathname.match(/^\/api\/environment-visuals\/(scenarios|weathers)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if(environmentMatch&&request.method==='GET'){
    if(!env.PUBLIC_SPRITES)return json({error:'R2 no conectado.'},503);
    try{
      const requestedRevision=url.searchParams.get('revision')||'',snap=await snapshot(env,requestedRevision||undefined);
      const [,category,id]=environmentMatch;
      if(!(category==='scenarios'&&id==='ud-neutral-default'&&snap.assets?.environment?.['scenarios/ud-neutral-default'])&&!Object.values(snap.catalog?.[category]||{}).some(x=>x?.definition?.imageId===id))return json({error:'Recurso no publicado.'},404);
      const key=`${category}/${id}`,path=snap.assets?.environment?.[key]||`published/${snap.revision}/environment/${key}.png`;
      const obj=await env.PUBLIC_SPRITES.get(path);
      return obj?new Response(obj.body,{headers:{'Content-Type':'image/png','Cache-Control':requestedRevision?'public, max-age=31536000, immutable':'public, max-age=300','X-Content-Type-Options':'nosniff'}}):json({error:'Recurso no encontrado.'},404);
    }catch(e){return json({error:String(e.message||e)},404);}
  }
  if(url.pathname==='/api/music-playlists'&&request.method==='GET'){
    try{const snap=await snapshot(env,url.searchParams.get('revision')||undefined);return json({ok:true,revision:snap.revision,playlists:snap.musicPlaylists||{lobby:[],battle:[]}});}catch(e){return json({error:String(e.message||e)},404);}
  }
  const audioMatch=url.pathname.match(/^\/api\/audio\/(global|scenarios)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if(audioMatch&&request.method==='GET'){
    if(!env.PUBLIC_SPRITES)return json({error:'Audio público no conectado.'},503);
    try{
      const requestedRevision=url.searchParams.get('revision')||'',snap=await snapshot(env,requestedRevision||undefined);
      const [,category,id]=audioMatch,key=category==='global'?id:`scenarios/${id}`;
      if(category==='scenarios'&&!Object.values(snap.catalog?.scenarios||{}).some(x=>x?.definition?.soundId===id))return json({error:'Audio no publicado.'},404);
      const assetPath=snap.assets?.audio?.[key];
      if(!assetPath)return json({error:'Audio no configurado.'},404);
      const obj=await env.PUBLIC_SPRITES.get(assetPath);
      return obj?new Response(obj.body,{headers:{'Content-Type':'audio/mpeg','Cache-Control':requestedRevision?'public, max-age=31536000, immutable':'public, max-age=300','X-Content-Type-Options':'nosniff'}}):json({error:'Audio no encontrado.'},404);
    }catch(e){return json({error:String(e.message||e)},404);}
  }
  const playlistAudio=url.pathname.match(/^\/api\/music-file\/(lobby|battle)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if(playlistAudio&&request.method==='GET'){
    try{const snap=await snapshot(env,url.searchParams.get('revision')||undefined),[,mode,id]=playlistAudio;
      if(!(snap.musicPlaylists?.[mode]||[]).some(t=>t.id===id))return json({error:'Pista no publicada.'},404);
      const key=snap.assets?.audio?.[`playlists/${mode}/${id}`];if(!key)return json({error:'Pista sin recurso.'},404);
      const obj=await env.PUBLIC_SPRITES.get(key);return obj?new Response(obj.body,{headers:{'Content-Type':'audio/mpeg','Cache-Control':'public, max-age=300'}}):json({error:'Pista no encontrada.'},404);
    }catch(e){return json({error:String(e.message||e)},404);}
  }
  const idleMatch=url.pathname.match(/^\/api\/idle-gifs\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(front|back)$/);
  if(idleMatch&&request.method==='GET'){
    if(!env.PUBLIC_SPRITES)return json({error:'Sprites no conectados.'},503);
    try{const requestedRevision=url.searchParams.get('revision')||'',s=await snapshot(env,requestedRevision||undefined),[,id,view]=idleMatch;
      if(!s.catalog?.entities?.[id])return json({error:'Personaje no publicado.'},404);
      const key=s.assets?.idleGifs?.[`${id}/${view}`];if(!key)return json({error:'GIF no publicado.'},404);
      const asset=await env.PUBLIC_SPRITES.get(key);
      return asset?new Response(asset.body,{headers:{'Content-Type':'image/gif','Cache-Control':requestedRevision?'public, max-age=31536000, immutable':'public, max-age=300','X-Content-Type-Options':'nosniff'}}):json({error:'GIF no disponible.'},404);
    }catch(e){return json({error:String(e.message||e)},404);}
  }
  const spriteMatch=url.pathname.match(/^\/api\/sprites\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);if(spriteMatch&&request.method==="GET"){if(!env.PUBLIC_SPRITES)return json({error:"Sprites públicos no conectados."},503);try{const requestedRevision=url.searchParams.get("revision")||"",s=await snapshot(env,requestedRevision||undefined),id=spriteMatch[1],published=Object.values(s.catalog?.entities||{}).some(e=>e?.definition?.spriteId===id);if(!published)return json({error:"Sprite no publicado."},404);const assetPath=s.assets?.sprites?.[id]||`published/${s.revision}/sprites/${id}.png`;const obj=await env.PUBLIC_SPRITES.get(assetPath);if(!obj)return json({error:"Sprite no encontrado en este parche."},404);return new Response(obj.body,{headers:{"Content-Type":"image/png","Cache-Control":requestedRevision?"public, max-age=31536000, immutable":"public, max-age=300","X-Content-Type-Options":"nosniff"}});}catch(e){return json({error:e.message},404);}}
  const itemSprite=url.pathname.match(/^\/api\/item-sprites\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
  if(itemSprite&&request.method==='GET'){try{if(!env.PUBLIC_SPRITES)throw Error('Sprites públicos no conectados.');const requestedRevision=url.searchParams.get('revision')||'',s=await snapshot(env,requestedRevision||undefined),id=itemSprite[1];if(!Object.values(s.catalog?.items||{}).some(x=>x?.definition?.spriteId===id))return json({error:'Consumible no publicado.'},404);const key=s.assets?.itemSprites?.[id];if(!key)return json({error:'Sprite no publicado.'},404);const obj=await env.PUBLIC_SPRITES.get(key);return obj?new Response(obj.body,{headers:{'Content-Type':'image/png','Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff'}}):json({error:'Sprite no encontrado.'},404);}catch(err){return json({error:String(err.message||err)},404);}}
  const typeMatch=url.pathname.match(/^\/api\/type-icons\/([a-z]+)$/);if(typeMatch&&request.method==="GET"){if(!TYPES.has(typeMatch[1]))return json({error:"Tipo desconocido."},404);if(!env.PUBLIC_SPRITES)return json({error:"Sprites públicos no conectados."},503);try{const requestedRevision=url.searchParams.get("revision")||"",s=await snapshot(env,requestedRevision||undefined),assetPath=s.assets?.typeIcons?.[typeMatch[1]]||`published/${s.revision}/type-icons/${typeMatch[1]}.png`,obj=await env.PUBLIC_SPRITES.get(assetPath);if(!obj)return json({error:"Icono no encontrado en este parche."},404);return new Response(obj.body,{headers:{"Content-Type":"image/png","Cache-Control":requestedRevision?"public, max-age=31536000, immutable":"public, max-age=300","X-Content-Type-Options":"nosniff"}});}catch(e){return json({error:e.message},404);}}
  if(url.pathname==="/api/practice"&&request.method==="POST"){
    try{
      if(!await allowCreation(request,env,'practice'))return json({error:'Demasiadas solicitudes en poco tiempo. Probá más tarde.'},429);
      const input=await readLimitedJson(request,4096),snap=await snapshot(env);
      const format=devSession&&input.format==='quick'?'quick':'normal';
      if(format==='quick'&&(!Array.isArray(input.rightTeam)||input.rightTeam.length>4))throw Error('La partida rápida admite hasta 4 rivales.');
      let previewEpoch=null;
      if(devSession){if(request.headers.get('Origin')!==url.origin)return json({error:'Solicitud no autorizada.'},403);const prepared=await previewProgressRequest(env,devSession,'internal-prepare',{team:{ids:input.leftTeam,items:input.leftItems},format});previewEpoch=prepared.epoch;}

      // A random, browser-held credential identifies one practice slot. It is
      // not a visible match seed and never affects combat randomness.
      const token=typeof input.token==='string'&&/^[0-9a-f-]{64,80}$/i.test(input.token)
        ?input.token:crypto.randomUUID()+crypto.randomUUID();
      const stub=env.ROOMS.get(env.ROOMS.idFromName((devSession?'beta-preview:'+devSession+':':'')+'practice:'+token));
      const response=await stub.fetch('https://room.internal/practice/init',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...input,token,revision:snap.revision,preview:!!devSession,previewSession:devSession||null,previewEpoch,format,accountId:(await authenticatedAccount(request,env))?.id||null})});
      const data=await response.json();
      return json({...data,...(response.ok?{token}:{})},response.status);
    }catch(e){return json({error:String(e.message||e)},e.status||400);}
  }
  const practiceMatch=url.pathname.match(/^\/api\/practice\/([0-9a-f-]{64,80})$/i);
  if(practiceMatch){
    if(devSession&&request.method==='POST'&&request.headers.get('Origin')!==url.origin)return json({error:'Solicitud no autorizada.'},403);
    const stub=env.ROOMS.get(env.ROOMS.idFromName((devSession?'beta-preview:'+devSession+':':'')+'practice:'+practiceMatch[1]));
    return stub.fetch(new Request('https://room.internal/practice/session',{method:request.method,headers:request.headers,body:['POST','PUT'].includes(request.method)?request.body:undefined,duplex:'half'}));
  }
  if(url.pathname==="/api/rooms"&&request.method==="POST"){
    let body;try{body=await readLimitedJson(request,2048,{allowEmpty:true});}catch(e){return json({error:String(e.message||e)},e.status||400);}
    if(!await allowCreation(request,env,'room'))return json({error:'Demasiadas salas creadas en poco tiempo.'},429);
    const code=makeCode(),id=env.ROOMS.idFromName((devSession?'beta-preview-room:':'')+code),stub=env.ROOMS.get(id),battleMode=body.battleMode==="doubles"?"doubles":"singles",teamMode=body.teamMode==="random"?"random":"picked";const init=await stub.fetch("https://room.internal/init",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code,createdAt:Date.now(),battleMode,teamMode,preview:!!devSession})});if(!init.ok)return json({error:"No se pudo crear la sala."},500);return json({code});}
  const roomMatch=url.pathname.match(/^\/api\/rooms\/([A-Z0-9]{6})$/i);if(roomMatch){const code=roomMatch[1].toUpperCase(),id=env.ROOMS.idFromName((devSession?'beta-preview-room:':'')+code),stub=env.ROOMS.get(id),target=new URL(request.url);target.pathname="/connect";target.searchParams.set("code",code);target.searchParams.set("name",cleanName(url.searchParams.get("name")));return stub.fetch(new Request(target,request));}
  if(env.ASSETS)return previewAsset(request,env,url,devSession);return json({error:"Ruta no encontrada."},404);
}};

export class Room{
  constructor(state,env){this.state=state;this.storage=state.storage;this.env=env;this.snapshotCache=new Map();this.roomQueue=Promise.resolve();}
  // Each room is authoritative. Serializing its async handlers prevents a pair of
  // selections, received almost simultaneously, from overwriting one another
  // after awaiting KV/cache reads. WebSocket messages and alarms share this lock.
  withRoomLock(handler){const step=this.roomQueue.then(handler,handler);this.roomQueue=step.then(()=>{},()=>{});return step;}
  async getSnapshot(revision){
    const key=revision||"current",cached=this.snapshotCache.get(key);
    // Immutable revisions are safe to cache. The current pointer is mutable; never cache it.
    if(revision&&cached)return cached;
    const value=await snapshot(this.env,revision);
    if(revision){this.snapshotCache.set(key,value);if(this.snapshotCache.size>3)this.snapshotCache.delete(this.snapshotCache.keys().next().value);}
    return value;
  }
  fetch(request){return this.withRoomLock(()=>this._fetch(request));}
  async _fetch(request){const url=new URL(request.url);
    if(url.pathname.startsWith('/preview/'))return handlePreviewDO(this,request);
    if(url.pathname.startsWith('/beta-story/'))return handleStoryDO(this,request,readLimitedJson);
    if(url.pathname.startsWith('/monitor/'))return handleMonitorDO(this,request);
    // Internal only: not mapped to any public URL until Beta battle onboarding is integrated.
    if(url.pathname.startsWith('/account-progression/'))return handleProgressionDO(this,request,readLimitedJson);
    // A single Durable Object is responsible for one account's counters.
    // A storage transaction writes the match marker and cumulative totals
    // together, so concurrent matches and retry after failure are safe.
    if(url.pathname==='/account-stats/read'&&request.method==='GET'){
      return json({ok:true,stats:await this.storage.get('account-stats-v1')||null});
    }
    if(url.pathname==='/account-stats/record'&&request.method==='POST'){
      const data=await readLimitedJson(request,4096);
      if(!/^[-a-z0-9:_]{1,120}$/i.test(data.matchKey||'')||!data.entry||typeof data.entry!=='object')return json({error:'Resultado inválido.'},400);
      const recorded=await this.storage.transaction(async tx=>{
        const marker='account-match-v1:'+data.matchKey;
        if(await tx.get(marker))return false;
        const old=await tx.get('account-stats-v1')||data.legacy;
        const updated=addMatchStats(old,data.entry);
        await tx.put('account-stats-v1',updated);
        await tx.put(marker,true);
        return true;
      });
      return json({ok:true,recorded});
    }
    if(url.pathname==='/creation-gate'&&request.method==='POST'){
      const {kind}=await request.json(),now=Date.now(),key='creation-gate-v1';
      if(!['practice','room'].includes(kind))return json({error:'Solicitud inválida.'},400);
      const old=await this.storage.get(key)||{start:now,practice:0,room:0};
      const count=now-old.start<3_600_000?old:{start:now,practice:0,room:0};
      // This is an anti-abuse guard (240 practice starts / 40 new rooms per hour),
      // not an arbitrary limit of 3 Practice matches.
      if(count[kind]>=(kind==='practice'?240:40))return json({error:'Límite de seguridad alcanzado.'},429);
      count[kind]++;await this.storage.put(key,count);await this.storage.setAlarm(count.start+3_600_000);
      return json({ok:true});
    }
    if(url.pathname.startsWith('/practice/')){
      try{
        if(url.pathname==='/practice/init'&&request.method==='POST'){
          const existing=await this.storage.get('practice');
          // Never overwrite a pending match: opening practice resumes it.
          if(existing&&Date.now()<existing.expiresAt&&existing.status==='playing')
            return json({ok:true,practice:publicPractice(existing),resumed:true});
          const body=await readLimitedJson(request,4096),snap=await this.getSnapshot(body.revision);
          // Assign consumables on the authoritative server for the ordinary practice UI.
          const botItems=body.preview===true&&body.botItems===true?Object.keys(snap.catalog.items||{}).map(id=>({id,key:crypto.getRandomValues(new Uint32Array(1))[0]})).sort((a,b)=>a.key-b.key).slice(0,body.format==='quick'?3:3).map(x=>x.id):body.rightItems||[];
          const practice=(body.preview===true?createPractice:alphaCreatePractice)({catalog:snap.catalog,chart:snap.chart,revision:snap.revision,mode:body.mode,difficulty:body.difficulty,leftTeam:body.leftTeam,rightTeam:body.rightTeam,leftItems:body.leftItems||[],rightItems:botItems});
          practice.preview=body.preview===true;practice.previewSession=practice.preview?body.previewSession:null;practice.previewEpoch=practice.preview?body.previewEpoch:null;practice.format=body.format==='quick'?'quick':'normal';practice.accountId=body.accountId||null;practice.matchKey=crypto.randomUUID();practice.monitorToken=body.token||null;
          await this.storage.put('practice',practice);await this.storage.setAlarm(practice.expiresAt);
          try{if(!practice.preview)await reportMatch(this.env,{id:'practice:'+body.token,kind:'practice',mode:practice.mode,status:'playing'});}catch(e){console.warn('Monitor:',String(e));}
          return json({ok:true,practice:publicPractice(practice)});
        }
        if(url.pathname!=='/practice/session')return json({error:'Ruta no encontrada.'},404);
        const practice=await this.storage.get('practice');
        if(!practice||Date.now()>=practice.expiresAt)return json({error:'La partida expiró o no existe.'},410);
        if(request.method==='GET'){if(practice.preview&&practice.status==='finished'&&!practice.progressCommitted){try{await commitPreviewPractice(this.env,practice);await this.storage.put('practice',practice);}catch(e){console.warn('Preview progression:',String(e));}}return json({ok:true,practice:publicPractice(practice)});}
        if(request.method==='DELETE')return json({error:'Terminá la partida antes de crear otra.'},409);
        if(request.method!=='POST')return json({error:'Método inválido.'},405);
        const input=await readLimitedJson(request,8192),snap=await this.getSnapshot(practice.revision);
        const state=(practice.preview?advancePractice:alphaAdvancePractice)(practice,input.operation,input,{catalog:snap.catalog,chart:snap.chart});
        if(practice.status==='finished'&&practice.accountId&&!practice.statsCommitted){
          const r=practice.lastState?.matchStats?.[0]||{};
          await recordAccountMatch(this.env,practice.accountId,'practice:'+practice.matchKey,{kind:'casual',mode:practice.mode,outcome:practice.outcome==='victory'?'win':practice.outcome==='draw'?'draw':'loss',damageDealt:r.damageDealt,damageReceived:r.damageReceived,defeated:r.defeated});
          practice.statsCommitted=true;
        }
        await this.storage.put('practice',practice);await this.storage.setAlarm(practice.expiresAt);
        if(practice.preview&&practice.status==='finished'){try{await commitPreviewPractice(this.env,practice);await this.storage.put('practice',practice);}catch(e){console.warn('Preview progression:',String(e));}}
        try{if(!practice.preview)await reportMatch(this.env,{id:'practice:'+practice.monitorToken,kind:'practice',mode:practice.mode,status:practice.status});}catch(e){console.warn('Monitor:',String(e));}
        return json({ok:true,practice:practice.preview?publicPractice(practice):state});
      }catch(e){return json({error:String(e.message||e)},e.status||400);}
    }
if(url.pathname==="/init"&&request.method==="POST"){const b=await request.json(),cur=await this.storage.get("room");if(!cur){await this.storage.put("room",{code:b.code,createdAt:b.createdAt,preview:b.preview===true,battleMode:b.battleMode==="doubles"?"doubles":"singles",teamMode:b.teamMode==="random"?"random":"picked",players:[],battle:null});await this.storage.setAlarm(Number(b.createdAt||Date.now())+6*60*60*1000);}return new Response("ok");}if(url.pathname!=="/connect")return new Response("Not found",{status:404});if(request.headers.get("Upgrade")!=="websocket")return new Response("Se requiere WebSocket",{status:426});const room=await this.getRoom();if(!room.code)return new Response(JSON.stringify({error:"La sala no existe o expiró."}),{status:404,headers:{"Content-Type":"application/json"}});const sockets=this.state.getWebSockets();
    const connectedAccount=await authenticatedAccount(request,this.env);
    const privatePreview=room.preview?await previewSession(request,this.env):null;
    let previewEpoch=null;if(room.preview){if(!privatePreview)return json({error:'Acceso privado requerido.'},403);try{previewEpoch=(await previewProgressRequest(this.env,privatePreview,'internal-prepare',{})).epoch;}catch(e){return json({error:String(e.message||e)},403);}}
    const credential=url.searchParams.get("session")||"";
    const existing=(room.players||[]).find(p=>p.session&&p.session===credential);
    // Never infer identity from an available socket: a disconnect must not free a player's seat.
    if(credential&&!existing)return json({error:"Credencial de sesión inválida."},403);
    const role=existing?.role||(!room.players.some(p=>p.role==="host")?"host":(!room.players.some(p=>p.role==="guest")?"guest":null));
    if(!role)return json({error:"La sala ya tiene dos participantes. Necesitás tu sesión para volver."},409);
    const name=existing?.name||cleanName(connectedAccount?.nick||url.searchParams.get("name"));
    const session=existing?.session||crypto.randomUUID()+"-"+crypto.randomUUID();
    const connectionId=crypto.randomUUID();
    if(existing?.previewSession&&(existing.previewSession!==privatePreview||existing.previewEpoch!==previewEpoch))return json({error:'Esta plaza pertenece a otra sesión de prueba.'},403);
    if(existing?.accountId&&connectedAccount?.id!==existing.accountId)return json({error:'Esta plaza pertenece a otra cuenta.'},403);
    const pair=new WebSocketPair(),client=pair[0],server=pair[1];
    this.state.acceptWebSocket(server);
    server.serializeAttachment({role,name,connectionId});
    let player=existing;
    if(!player){player={role,name,session,accountId:connectedAccount?.id||null,previewSession:privatePreview,previewEpoch,ready:false,team:[],items:[],runtimeTeam:[],connected:true};room.players.push(player);}
    player.connectionId=connectionId;
    player.connected=true;
    await this.storage.put("room",room);await this.reportRoom(room);
    // Older devices remain subscribed, but are read-only. Their actions are rejected server-side.
    for(const old of sockets){if(old===server)continue;const a=old.deserializeAttachment()||{};if(a.role===role)this.send(old,{type:"session_observer",message:"Esta sesión se controla desde un dispositivo más reciente."});}
    this.send(server,{type:"welcome",role,code:room.code,session,controller:true});
    this.send(server,{type:"room",room:this.publicRoom(room)});
    if(room.battle)this.send(server,{type:"battle_sync",battle:this.publicBattle(room,role)});
    this.broadcastRoom(room);
    return new Response(null,{status:101,webSocket:client});}
  webSocketMessage(socket,message){if((this.state.getTags?.(socket)||[]).includes('admin-monitor'))return this.withRoomLock(async()=>{this.send(socket,{type:'snapshot',data:await monitorSnapshot(this)});});return this.withRoomLock(()=>this._webSocketMessage(socket,message));}
  async _webSocketMessage(socket,message){
    if((typeof message==='string'?message.length:message?.byteLength||0)>8192){this.send(socket,{type:'error',message:'Mensaje demasiado grande.'});return;}
    let data;try{data=JSON.parse(typeof message==="string"?message:new TextDecoder().decode(message));}catch{return;}const role=socket.deserializeAttachment()?.role;if(!role)return;const room=await this.getRoom(),player=room.players.find(p=>p.role===role);if(!player)return;const attachment=socket.deserializeAttachment()||{};if(attachment.connectionId!==player.connectionId){this.send(socket,{type:"session_observer",message:"Solo el dispositivo más reciente puede realizar acciones."});return;}
    if(data.type==="ping"){this.send(socket,{type:"pong",at:Date.now()});return;}
    if(data.type==="leave_room"){
      // Explicit exit frees the seat; losing the socket never does.
      const previousBattle=room.battle;
      room.players=room.players.filter(p=>p.role!==role);
      if(previousBattle?.status==="playing"){
        previousBattle.status="finished";previousBattle.phase="finished";
        previousBattle.winner=role==="host"?"guest":"host";
        previousBattle.finishReason="opponent_left";
      }
      room.battle=null;
      await this.storage.put("room",room);await this.reportRoom(room);
      this.send(socket,{type:"left_room"});
      this.broadcast({type:"battle_return_lobby"});
      this.broadcast({type:"notice",message:"El otro jugador salió de la sala."});
      this.broadcastRoom(room);
      try{socket.close(1000,"Salió de la sala");}catch{}
      return;
    }

    if(data.type==="settings"){if(role!=="host"){this.send(socket,{type:"error",message:"Solo el creador puede cambiar la modalidad."});return;}if(room.battle?.status==="playing"){this.send(socket,{type:"error",message:"No se puede cambiar la modalidad durante una batalla."});return;}room.battleMode=data.battleMode==="doubles"?"doubles":"singles";room.teamMode=data.teamMode==="random"?"random":"picked";for(const p of room.players)p.ready=false;await this.storage.put("room",room);await this.reportRoom(room);this.broadcastRoom(room);return;}
    if(data.type==="team"){if(room.battle?.status==="playing"){this.send(socket,{type:"error",message:"No podés cambiar el equipo durante una batalla."});return;}let s;try{s=await this.getSnapshot();}catch(e){this.send(socket,{type:"error",message:e.message});return;}if(!Array.isArray(data.team)||data.team.length!==8||new Set(data.team).size!==8||data.team.some(id=>!ID.test(id||"")||!s.catalog.entities[id])){this.send(socket,{type:"error",message:"El equipo debe contener 8 personajes publicados distintos."});return;}player.team=[...data.team];if(data.items!==undefined){const a=data.items;if(!Array.isArray(a)||a.length>3||new Set(a).size!==a.length||a.some(id=>!ID.test(id||'')||!s.catalog?.items?.[id])){this.send(socket,{type:'error',message:'Selección de consumibles inválida.'});return;}player.items=[...a];}player.ready=false;}
    else if(data.type==='items'){if(room.battle?.status==='playing'){this.send(socket,{type:'error',message:'No se pueden modificar consumibles durante el combate.'});return;}const s=await this.getSnapshot(),a=data.items;if(!Array.isArray(a)||a.length>3||new Set(a).size!==a.length||a.some(id=>!ID.test(id||'')||!s.catalog?.items?.[id])){this.send(socket,{type:'error',message:'Selección de consumibles inválida.'});return;}player.items=[...a];player.ready=false;}
    else if(data.type==="ready"){if(room.teamMode==="picked"&&player.team.length!==8){this.send(socket,{type:"error",message:"Guardá un equipo de 8 antes de marcarte listo."});return;}player.ready=!!data.ready;}
    else if(data.type==="select_order"){const b=room.battle;if(b?.status!=="playing"||b.phase!=="action"){this.send(socket,{type:"error",message:"Ahora no se están eligiendo acciones."});return;}if(Number.isInteger(data.round)&&data.round!==b.round){this.send(socket,{type:"error",message:"Esa selección pertenece a otra ronda. Volvé a sincronizar."});this.send(socket,{type:"battle_sync",battle:this.publicBattle(room,role)});return;}if(b.selectionDeadline&&Date.now()>=b.selectionDeadline){
      // Deadline is authoritative, but a previously committed order must not
      // suddenly count as an unanswered turn.
      if(!b.pending?.[role])await this.finishOnTimeout(room,role);return;
    }if(b.pending?.[role]){this.send(socket,{type:"order_accepted",round:b.round});return;}try{const normalized=await this.normalizeOrder(room,role,data.order);b.selection[role]=normalized;b.pending[role]=normalized;await this.storage.put("room",room);await this.reportRoom(room);this.send(socket,{type:"order_accepted",round:b.round});this.broadcast({type:"battle_selection",round:b.round,host:!!b.pending.host,guest:!!b.pending.guest});if(b.pending.host&&b.pending.guest)await this.resolveRound(room);}catch(e){this.send(socket,{type:"error",message:String(e.message||e)});}return;}
    else if(data.type==="cancel_selection"){
      const b=room.battle;
      if(b?.status!=="playing"||b.phase!=="action")return;
      // A single accepted order may be withdrawn while the other seat has not committed.
      if(b.pending?.[role]&&b.pending?.[role==="host"?"guest":"host"]){
        this.send(socket,{type:"error",message:"La ronda ya está resolviéndose."});return;
      }
      b.selection[role]=null;b.pending[role]=null;
      await this.storage.put("room",room);await this.reportRoom(room);
      this.send(socket,{type:"selection_cancelled",round:b.round});
      this.broadcast({type:"battle_selection",round:b.round,host:!!b.pending.host,guest:!!b.pending.guest});return;
    }
    else if(data.type==="order"){await this.handleOrder(socket,room,role,data.order);return;}
    else if(data.type==="replacement"){await this.handleReplacement(socket,room,role,data.choices);return;}
    else if(data.type==="surrender"){if(room.battle?.status!=="playing")return;room.battle.status="finished";room.battle.winner=role==="host"?"guest":"host";room.battle.finishReason="surrender";await this.storage.put("room",room);await this.reportRoom(room);await this.finalizeAccountStats(room);this.broadcastBattle(room,"battle_result",{reason:"surrender"});return;}
    else if(data.type==="return_lobby"){if(room.battle?.status!=="finished")return;await this.resetAfterBattle(room);return;}
    else{this.send(socket,{type:"error",message:"Mensaje no reconocido por el servidor."});return;}
    await this.storage.put("room",room);await this.reportRoom(room);this.broadcastRoom(room);await this.maybeStartBattle(room);
  }
  async maybeStartBattle(room){if(room.battle?.status==="playing")return;const host=room.players.find(p=>p.role==="host"),guest=room.players.find(p=>p.role==="guest");if(!host||!guest||!host.ready||!guest.ready)return;let s;try{s=await this.getSnapshot();}catch(e){this.broadcast({type:"error",message:e.message});return;}try{if(room.teamMode==="random"){host.runtimeTeam=randomTeam(s.catalog);guest.runtimeTeam=randomTeam(s.catalog);}else{if(host.team.length!==8||guest.team.length!==8)return;host.runtimeTeam=[...host.team];guest.runtimeTeam=[...guest.team];}await freezeSnapshot(this.env,s);const result=simulate({leftTeam:host.runtimeTeam,rightTeam:guest.runtimeTeam,catalog:s.catalog,chart:s.chart,leftItems:host.items||[],rightItems:guest.items||[],turns:0,mode:room.battleMode,randomTape:[],includeCheckpoint:true});room.battle={matchKey:crypto.randomUUID(),statsCommitted:false,status:"playing",phase:"action",mode:room.battleMode,teamMode:room.teamMode,revision:s.revision,round:1,leftOrders:[],rightOrders:[],leftReplacements:[],rightReplacements:[],pending:{host:null,guest:null},selection:{host:null,guest:null},replacementPending:{host:null,guest:null},selectionDeadline:Date.now()+actionLimit(room.battleMode)+narrationAllowanceMs(result.log),replacementDeadline:null,randomTape:[],checkpoint:result.checkpoint,logLength:result.log.length,lastState:compactResult(result),recentLog:result.log.slice(-120),winner:null,finishReason:null};await this.storage.put("room",room);await this.reportRoom(room);await this.storage.setAlarm(room.battle.selectionDeadline);this.broadcastBattle(room,"battle_start",{logs:result.log,visualEvents:result.visualEvents});}catch(e){this.broadcast({type:"error",message:"No se pudo iniciar: "+String(e.message||e)});}}
  sideForRole(role){return role==="host"?"left":"right";}
  async normalizeOrder(room,role,order){const b=room.battle;if(!b||b.status!=="playing"||b.phase!=="action")throw Error("La batalla no está esperando acciones.");if(!order||typeof order!=="object"||!Array.isArray(order.actions))throw Error("Acciones inválidas.");const side=this.sideForRole(role),active=side==="left"?b.lastState.leftActive:b.lastState.rightActive,team=side==="left"?b.lastState.leftTeam:b.lastState.rightTeam,needed=b.mode==="doubles"?2:1,s=await this.getSnapshot(b.revision),out=[],destinations=new Set(),reservedItems=new Set(),ownedItems=room.players.find(p=>p.role===role)?.items||[];for(let slot=0;slot<needed;slot++){const unit=active.find(u=>Number(u.activeSlot)===slot);if(!unit||unit.hp<=0)continue;const raw=order.actions.find(a=>Number(a.slot)===slot);const locked=unit.effects?.some(e=>e.id==='movement_locked');
        if(locked){out.push({slot,idle:true});continue;}
        if(!raw)throw Error(`Falta la acción del personaje ${slot+1}.`);
        if(raw.idle===true)throw Error('No hacer nada manualmente no está permitido.');
        if(raw.switch!==undefined){const i=Number(raw.switch);if(!Number.isInteger(i)||i<0||i>=team.length||team[i].hp<=0||b.lastState[side+"ActiveIndexes"].includes(i)||destinations.has(i))throw Error("Cambio inválido.");destinations.add(i);out.push({slot,switch:i});continue;}if(typeof raw.move!=="string"||!ID.test(raw.move))throw Error("Movimiento inválido.");const ent=s.catalog.entities[unit.id],allowed=[...(ent?.definition?.moveIds||[]),ent?.definition?.uniqueMoveId].filter(Boolean);if(!allowed.includes(raw.move))throw Error("Ese movimiento no pertenece al personaje activo.");if((unit.cooldowns?.[raw.move]||0)>0)throw Error("Ese movimiento todavía está en cooldown.");const m=s.catalog.moves[raw.move],targeting=normalizeMoveTarget(m?.definition||{}),act={slot,move:raw.move};if(b.mode==="doubles"&&targeting==="single"){const t=raw.target;if(!t||!["left","right"].includes(t.side)||![0,1].includes(Number(t.slot)))throw Error("Elegí un objetivo válido.");const targetActive=t.side==="left"?b.lastState.leftActive:b.lastState.rightActive,target=targetActive.find(x=>Number(x.activeSlot)===Number(t.slot));if(!target||target.hp<=0||(t.side===side&&Number(t.slot)===slot))throw Error("Ese personaje no puede ser objetivo.");act.target={side:t.side,slot:Number(t.slot)};}if(raw.switchChoice){const c=raw.switchChoice,i=Number(c.teamIndex);if(c.side!==side||Number(c.slot)!==slot||!Number.isInteger(i)||i<0||i>=team.length||team[i].hp<=0||b.lastState[side+"ActiveIndexes"].includes(i))throw Error("Relevo del efecto inválido.");act.switchChoice={side,slot,teamIndex:i};}if(raw.item!==undefined){const id=String(raw.item);if(!ownedItems.includes(id)||b.lastState.usedItems?.[side]?.includes(id)||reservedItems.has(id))throw Error('Consumible inválido, consumido o reservado.');reservedItems.add(id);act.item=id;}out.push(act);}return{actions:out};}
  async handleOrder(socket,room,role,order){const b=room.battle;if(!b||b.status!=="playing"||b.phase!=="action"){this.send(socket,{type:"error",message:"La batalla no está esperando acciones."});return;}if(b.selectionDeadline&&Date.now()>=b.selectionDeadline){await this.finishOnTimeout(room,role);return;}if(b.pending[role]){this.send(socket,{type:"order_accepted",round:b.round});return;}const selected=b.selection[role];if(!selected){this.send(socket,{type:"error",message:"Primero seleccioná tus acciones."});return;}if(JSON.stringify(selected)!==JSON.stringify(order)){this.send(socket,{type:"error",message:"La selección cambió. Elegí las acciones nuevamente."});return;}b.pending[role]=selected;await this.storage.put("room",room);await this.reportRoom(room);this.send(socket,{type:"order_accepted",round:b.round});if(b.pending.host&&b.pending.guest)await this.resolveRound(room);}
  async resolveRound(room){
    const b=room.battle;
    if(!b||b.status!=="playing"||!b.pending?.host||!b.pending?.guest||!["action","resolving"].includes(b.phase))return;
    const host=room.players.find(p=>p.role==="host"),guest=room.players.find(p=>p.role==="guest");
    // Once both orders are accepted, no selection timeout can award a victory.
    // Persist this state before external reads or game simulation. If that work
    // fails, an alarm retries the SAME accepted actions rather than discarding them.
    b.phase="resolving";b.selectionDeadline=null;b.resolveRetries=Number(b.resolveRetries||0);
    await this.storage.put("room",room);await this.reportRoom(room);
    await this.storage.setAlarm(Date.now()+30_000);
    try{const s=await this.getSnapshot(b.revision),leftOrders=[...b.leftOrders,b.pending.host],rightOrders=[...b.rightOrders,b.pending.guest],result=simulate({leftTeam:host.runtimeTeam,rightTeam:guest.runtimeTeam,catalog:s.catalog,chart:s.chart,turns:b.round,mode:b.mode,leftOrders,rightOrders,leftReplacements:b.leftReplacements,rightReplacements:b.rightReplacements,randomTape:b.checkpoint?[]:b.randomTape,
  resume:b.checkpoint||null,includeCheckpoint:true}),start=b.logLength||0,
  newLogs=b.checkpoint?result.log:result.log.slice(start),
  newVisual=b.checkpoint?result.visualEvents.map(e=>({...e,logIndex:e.logIndex+start})):result.visualEvents.filter(e=>e.logIndex>=start);b.leftOrders=leftOrders;b.rightOrders=rightOrders;b.randomTape=b.checkpoint?[]:result.randomTape;b.checkpoint=result.checkpoint;b.logLength=start+newLogs.length;b.lastState=compactResult(result);b.recentLog=[...b.recentLog,...newLogs].slice(-160);b.pending={host:null,guest:null};b.selection={host:null,guest:null};b.selectionDeadline=null;b.resolveRetries=0;b.lastResolveError=null;const outcome=completedOutcome(result);if(outcome.finished){b.status="finished";b.phase="finished";b.winner=outcome.winner;b.finishReason=outcome.reason;}else if(["left","right"].some(side=>(result.needsReplacement[side]?.length||0)>0&&result[side+"Team"].some((unit,i)=>unit.hp>0&&!result[side+"ActiveIndexes"].includes(i)))){b.phase="replacement";b.replacementPending={host:null,guest:null};b.replacementDeadline=Date.now()+replacementLimit(b.mode, Math.max(b.lastState?.needsReplacement?.left?.length||0,b.lastState?.needsReplacement?.right?.length||0))+narrationAllowanceMs(newLogs);}else{b.round++;b.phase="action";b.selectionDeadline=Date.now()+actionLimit(b.mode)+narrationAllowanceMs(newLogs);}await this.storage.put("room",room);await this.reportRoom(room);await this.storage.setAlarm(b.replacementDeadline||b.selectionDeadline||Number(room.createdAt||Date.now())+6*60*60*1000);if(outcome.finished)await this.finalizeAccountStats(room);this.broadcastBattle(room,outcome.finished?"battle_result":"battle_round",{logs:newLogs,visualEvents:newVisual,logStart:start});}catch(e){
      b.phase="resolving";b.selectionDeadline=null;b.resolveRetries=Number(b.resolveRetries||0)+1;
      b.lastResolveError=String(e?.message||e).slice(0,300);
      console.error("[Universal Duels] Error temporal resolviendo turno",{room:room.code,round:b.round,attempt:b.resolveRetries,error:b.lastResolveError});
      const backoffMs=Math.min(30_000,2_000*2**Math.min(4,b.resolveRetries-1));
      await this.storage.put("room",room);await this.reportRoom(room);
      await this.storage.setAlarm(Date.now()+backoffMs);
      this.broadcastBattle(room,"battle_retry",{message:"El servidor está reintentando resolver la ronda. Tus acciones siguen guardadas.",retryInMs:backoffMs});
    }
  }
  normalizeReplacement(room,role,choices){
    const b=room.battle,side=this.sideForRole(role),required=b.lastState.needsReplacement?.[side]||[];
    if(!required.length)return [];
    const team=side==="left"?b.lastState.leftTeam:b.lastState.rightTeam,active=side==="left"?b.lastState.leftActiveIndexes:b.lastState.rightActiveIndexes;
    const available=team.map((unit,i)=>unit.hp>0&&!active.includes(i)?i:-1).filter(i=>i>=0);
    const count=Math.min(required.length,available.length);
    if(!Array.isArray(choices)||choices.length!==count)throw Error("Elegí los reemplazos disponibles.");
    const used=new Set(),slots=new Set();
    return choices.map(c=>{
      const slot=Number(c?.slot),i=Number(c?.teamIndex);
      if(!required.includes(slot)||slots.has(slot)||!available.includes(i)||used.has(i))throw Error("Reemplazo inválido.");
      used.add(i);slots.add(slot);return{slot,teamIndex:i};
    });
  }
  randomReplacements(b,role){
    const side=this.sideForRole(role),required=[...(b.lastState.needsReplacement?.[side]||[])];
    const team=side==="left"?b.lastState.leftTeam:b.lastState.rightTeam,active=side==="left"?b.lastState.leftActiveIndexes:b.lastState.rightActiveIndexes;
    const available=team.map((unit,i)=>unit.hp>0&&!active.includes(i)?i:-1).filter(i=>i>=0);
    const pick=n=>{const bytes=new Uint32Array(1);crypto.getRandomValues(bytes);return bytes[0]%n;};
    const choices=[];
    while(required.length&&available.length){const slot=required.splice(pick(required.length),1)[0],teamIndex=available.splice(pick(available.length),1)[0];choices.push({slot,teamIndex});}
    return choices;
  }
  async finalizeAccountStats(room){
    const b=room.battle;if(!b||b.status!=='finished'||b.statsCommitted)return;
    for(const player of room.players||[]){
      const side=player.role==='host'?0:1,metrics=b.lastState?.matchStats?.[side]||{};
      if(room.preview&&player.previewSession&&player.previewEpoch&&b.finishReason!=='surrender'&&b.finishReason!=='timeout'&&room.players.some(p=>p.role!==player.role&&p.previewSession&&p.previewSession!==player.previewSession)){
        try{await previewProgressRequest(this.env,player.previewSession,'internal-match',{epoch:player.previewEpoch,eventId:'room:'+(b.matchKey||room.code+':'+room.createdAt),entry:{kind:'private',format:'normal',mode:b.mode,outcome:!b.winner?'draw':b.winner===player.role?'win':'loss',damage:metrics.damageDealt,defeated:metrics.defeated,itemsUsed:b.lastState?.usedItems?.[side===0?'left':'right']?.length||0,humanOpponent:true}});}catch(e){console.warn('Preview room progression:',String(e));}
      }
      if(!player.accountId)continue;
      await recordAccountMatch(this.env,player.accountId,'room:'+(b.matchKey||room.code+':'+room.createdAt),{
        kind:'salas',mode:b.mode,outcome:!b.winner?'draw':b.winner===player.role?'win':'loss',
        damageDealt:metrics.damageDealt,damageReceived:metrics.damageReceived,defeated:metrics.defeated});
    }
    b.statsCommitted=true;await this.storage.put('room',room);
  }
  async finishOnTimeout(room,loser){
    const b=room.battle;b.status="finished";b.phase="finished";b.winner=loser==="host"?"guest":"host";b.finishReason="timeout";b.selectionDeadline=null;b.replacementDeadline=null;
    await this.storage.put("room",room);await this.reportRoom(room);await this.finalizeAccountStats(room);this.broadcastBattle(room,"battle_result");
  }
  async handleReplacement(socket,room,role,choices){const b=room.battle;if(!b||b.status!=="playing"||b.phase!=="replacement"){this.send(socket,{type:"error",message:"Ahora no se están eligiendo reemplazos."});return;}if(b.replacementDeadline&&Date.now()>=b.replacementDeadline){this.send(socket,{type:"error",message:"Terminó el tiempo de sustitución."});return;}let normalized;try{normalized=this.normalizeReplacement(room,role,choices);}catch(e){this.send(socket,{type:"error",message:String(e.message||e)});return;}b.replacementPending[role]=normalized;await this.storage.put("room",room);await this.reportRoom(room);const hostNeeds=(b.lastState.needsReplacement.left||[]).length>0,guestNeeds=(b.lastState.needsReplacement.right||[]).length>0;if((!hostNeeds||b.replacementPending.host)&&(!guestNeeds||b.replacementPending.guest))await this.applyReplacements(room);else this.broadcastBattle(room,"battle_replacement_waiting");}
  async applyReplacements(room){const b=room.battle,host=room.players.find(p=>p.role==="host"),guest=room.players.find(p=>p.role==="guest"),left=[...b.leftReplacements],right=[...b.rightReplacements];left[b.round-1]={choices:b.replacementPending.host||[]};right[b.round-1]={choices:b.replacementPending.guest||[]};try{const s=await this.getSnapshot(b.revision),result=simulate({leftTeam:host.runtimeTeam,rightTeam:guest.runtimeTeam,catalog:s.catalog,chart:s.chart,turns:b.round,mode:b.mode,leftOrders:b.leftOrders,rightOrders:b.rightOrders,leftReplacements:left,rightReplacements:right,randomTape:b.checkpoint?[]:b.randomTape,
  resume:b.checkpoint||null,replacementsOnly:!!b.checkpoint,includeCheckpoint:true}),start=b.logLength,
  newLogs=b.checkpoint?result.log:result.log.slice(start),
  newVisual=b.checkpoint?result.visualEvents.map(e=>({...e,logIndex:e.logIndex+start})):result.visualEvents.filter(e=>e.logIndex>=start);b.leftReplacements=left;b.rightReplacements=right;b.randomTape=b.checkpoint?[]:result.randomTape;b.checkpoint=result.checkpoint;b.logLength=start+newLogs.length;b.lastState=compactResult(result);b.recentLog=[...b.recentLog,...newLogs].slice(-160);b.replacementPending={host:null,guest:null};b.round++;b.phase="action";b.replacementDeadline=null;b.selectionDeadline=Date.now()+actionLimit(b.mode)+narrationAllowanceMs(newLogs);await this.storage.put("room",room);await this.reportRoom(room);await this.storage.setAlarm(b.selectionDeadline);this.broadcastBattle(room,"battle_replacement",{logs:newLogs,visualEvents:newVisual,logStart:start});}catch(e){this.broadcast({type:"error",message:"No se pudo aplicar el reemplazo: "+String(e.message||e)});}}
  async resetAfterBattle(room){for(const p of room.players){p.ready=false;p.runtimeTeam=[];}room.battle=null;await this.storage.put("room",room);await this.reportRoom(room);this.broadcast({type:"battle_return_lobby"});this.broadcastRoom(room);}
  publicBattle(room,role){const b=room.battle;if(!b)return null;return{status:b.status,phase:b.phase,mode:b.mode,teamMode:b.teamMode,revision:b.revision,round:b.round,state:{...b.lastState,items:{left:role==='host'?[...(b.lastState?.items?.left||[])]:[],right:role==='guest'?[...(b.lastState?.items?.right||[])]:[]}},recentLog:b.recentLog||[],winner:b.winner||null,finishReason:b.finishReason||null,submitted:!!b.pending?.[role],opponentSubmitted:!!b.pending?.[role==="host"?"guest":"host"],selected:!!b.selection?.[role],opponentSelected:!!b.selection?.[role==="host"?"guest":"host"],replacementSubmitted:!!b.replacementPending?.[role],resolving:b.phase==="resolving",selectionDeadline:b.selectionDeadline||null,replacementDeadline:b.replacementDeadline||null};}
  broadcastBattle(room,type,extra={}){for(const s of this.state.getWebSockets()){let role;try{role=s.deserializeAttachment()?.role}catch{}if(role)this.send(s,{type,battle:this.publicBattle(room,role),...extra});}}
  broadcastRoom(room){this.broadcast({type:"room",room:this.publicRoom(room)});}publicRoom(room){return{code:room.code,battleMode:room.battleMode||"singles",teamMode:room.teamMode||"picked",players:(room.players||[]).map(p=>({role:p.role,name:p.name,ready:!!p.ready,teamCount:(p.team||[]).length,connected:!!p.connected})),capacity:2,battleStatus:room.battle?.status||null};}
  async webSocketClose(socket){if(!(this.state.getTags?.(socket)||[]).includes('admin-monitor'))await this.removeSocket(socket);}async webSocketError(socket){if(!(this.state.getTags?.(socket)||[]).includes('admin-monitor'))await this.removeSocket(socket);}  removeSocket(socket){return this.withRoomLock(()=>this._removeSocket(socket));}
  async _removeSocket(socket){let a={};try{a=socket.deserializeAttachment()||{}}catch{}const room=await this.getRoom(),p=room.players.find(x=>x.role===a.role);if(!p||p.connectionId!==a.connectionId)return;p.connected=false;await this.storage.put("room",room);await this.reportRoom(room);this.broadcastRoom(room);this.broadcast({type:"notice",message:"Un jugador se desconectó. Su partida continuará y podrá reconectarse."});}
  alarm(){return this.withRoomLock(()=>this._alarm());}
  async _alarm(){
    if(await previewAlarm(this))return;
    // Monitoring DO uses expiry alarms; ordinary room/practice alarms remain unchanged.
    if(await this.storage.get('monitor:totals')){const data=await monitorSnapshot(this);for(const ws of this.state.getWebSockets('admin-monitor'))this.send(ws,{type:'snapshot',data});if(data.connected||data.roomBattles||data.practiceBattles||this.state.getWebSockets('admin-monitor').length)await this.storage.setAlarm(Date.now()+65_000);return;}
    const room=await this.getRoom(),now=Date.now(),b=room.battle;
    if(b?.status==="playing"&&b.phase==="resolving"){
      if(b.pending?.host&&b.pending?.guest){await this.resolveRound(room);return;}
      // Recover from an interrupted intermediate write, without inventing a result.
      b.phase="action";b.selectionDeadline=Date.now()+actionLimit(b.mode);
      await this.storage.put("room",room);await this.reportRoom(room);await this.storage.setAlarm(b.selectionDeadline);
      this.broadcastBattle(room,"battle_sync");return;
    }
    if(b?.status==="playing"&&b.phase==="action"&&b.selectionDeadline){
      if(b.selectionDeadline<=now){
        // The acknowledged and validated select_order is already an explicit decision.
        // If a confirm packet is lost during a disconnect, do not turn two valid
        // selections into an artificial double-timeout. The timer remains strict
        // for players who did not make a valid selection.
        for(const role of ['host','guest'])if(!b.pending?.[role]&&b.selection?.[role])b.pending[role]=b.selection[role];
        const missing=["host","guest"].filter(role=>!b.pending?.[role]);
        if(missing.length===2){b.status="finished";b.phase="finished";b.winner=null;b.finishReason="both_timeout";b.selectionDeadline=null;await this.storage.put("room",room);await this.reportRoom(room);await this.finalizeAccountStats(room);this.broadcastBattle(room,"battle_result");}
        else if(missing.length===1)await this.finishOnTimeout(room,missing[0]);
        else await this.resolveRound(room);
        return;
      }
      await this.storage.setAlarm(b.selectionDeadline);return;
    }
    if(b?.status==="playing"&&b.phase==="replacement"&&b.replacementDeadline){
      if(b.replacementDeadline<=now){
        for(const role of ["host","guest"])if(!b.replacementPending[role])b.replacementPending[role]=this.randomReplacements(b,role);
        await this.applyReplacements(room);return;
      }
      await this.storage.setAlarm(b.replacementDeadline);return;
    }
    const practice=await this.storage.get('practice');
    if(practice){if(now>=practice.expiresAt)await this.storage.delete('practice');else await this.storage.setAlarm(practice.expiresAt);return;}
    const expires=Number(room.createdAt||now)+6*60*60*1000;
    if(now<expires){await this.storage.setAlarm(expires);return;}
    for(const socket of this.state.getWebSockets()){try{socket.close(1000,"Sala expirada")}catch{}}
    await this.storage.delete("room");
  }
  async reportRoom(room){
    if(!room?.code||room.preview)return;
    try{await reportMatch(this.env,{id:'room:'+room.code,kind:'room',code:room.code,mode:room.battleMode,status:room.battle?.status||'waiting',players:(room.players||[]).filter(p=>p.connected).length});}catch(e){console.warn('Monitor no disponible:',String(e));}
  }
  async getRoom(){return(await this.storage.get("room"))||{code:"",players:[],battle:null};}send(socket,data){try{socket.send(JSON.stringify(data))}catch{}}broadcast(data){for(const socket of this.state.getWebSockets())this.send(socket,data);}
}
