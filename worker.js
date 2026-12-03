import {betaAssetsEditorApi} from './beta-assets.js';
import { slowGif } from './idle-gif.js';
import { menuScenesEditorApi } from './menu-scenes.js';
import { validateDefinition } from "./catalog-validation.js";
import {generateAICharacter,getAICatalogCounts} from "./ai-character.js";
import {readFullDraftCatalog,mergePublishedAndDraftCatalog} from "./ai-catalog.js";
import {recordAIGeneration,approveAIGeneration,deleteAIGeneration,listAIGenerations,listApprovedAIMemories,previewAIGeneration,learningContext} from "./ai-memory.js";
import {choosePracticeActions} from "./practice-ai.js";
import { simulate } from "./battle-engine.js";
import {validateRelease,publicationDiff,nextHistory,selectRelease} from "./release-control.js";
import {normalizeRegressionCase,runRegressionCase} from "./regression-suite.js";
import {releaseResources} from "./release-assets.js";

import { createRemoteJWKSet, jwtVerify } from "jose";
const accessKeySets=new Map(); // Reuse fetched Access JWKS inside a warm Worker isolate.
// Bounded transformed-GIF cache (only for private, verified Access users).
// ETags ensure an overwritten GIF never serves obsolete transformed bytes.
const resizedGifCache=new Map();let resizedGifBytes=0;
function cachedResizedGif(key,etag){const full=key+'|'+etag,hit=resizedGifCache.get(full);if(hit){resizedGifCache.delete(full);resizedGifCache.set(full,hit);}return hit||null;}
function saveResizedGif(key,etag,bytes){if(bytes.byteLength>2*1024*1024)return;const full=key+'|'+etag;const existing=resizedGifCache.get(full);if(existing){resizedGifBytes-=existing.byteLength;resizedGifCache.delete(full);}resizedGifCache.set(full,bytes);resizedGifBytes+=bytes.byteLength;while(resizedGifBytes>8*1024*1024||resizedGifCache.size>12){const first=resizedGifCache.keys().next().value;resizedGifBytes-=resizedGifCache.get(first).byteLength;resizedGifCache.delete(first);}}

// Respuestas JSON.
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      ...cors,
      "Content-Type": "application/json"
    }
  });

// Verifica identidad mediante Cloudflare Access.
async function verifyEditorAccess(request, env) {
  try {
    const token = request.headers.get("Cf-Access-Jwt-Assertion");

    if (!token || !env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD) {
      return null;
    }

    const teamDomain = env.ACCESS_TEAM_DOMAIN
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, "");
    const issuer = `https://${teamDomain}`;

    let keys = accessKeySets.get(issuer);
    if (!keys) {
      keys = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
      accessKeySets.set(issuer, keys);
    }

    // Cloudflare Access applies the application's allow policies before
    // issuing a JWT. Verify its signature, issuer and audience here, but
    // do not restrict access again to a single, hard-coded editor email.
    const { payload } = await jwtVerify(token, keys, {
      issuer,
      audience: env.ACCESS_AUD
    });
    if (!String(payload.email || "").trim()) return null;

    return payload;
  } catch {
    return null;
  }
}

// Respuestas privadas sin CORS público.
const privateJson = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });

const RELEASE_CATEGORIES=['effects','moves','abilities','entities','weathers','fields','scenarios','statuses','tags','tutorial','items'];
export async function candidateFromDrafts(env){
  // Independent draft categories can be read in parallel. Small bounded batches
  // avoid serial KV round-trips without saturating the Worker with 11 large scans.
  async function readCategory(category){
    const prefix=`catalog-v1:${category}:`,entries=[];let cursor,pages=0;
    do{
      if(++pages>100)throw Error('Hay demasiadas páginas de catálogo para preparar el parche.');
      const page=await env.EDITOR_DRAFTS.list({prefix,limit:1000,...(cursor?{cursor}:{})});
      const values=await Promise.all(page.keys.map(k=>env.EDITOR_DRAFTS.get(k.name,'json')));
      entries.push(...values.filter(Boolean));cursor=page.list_complete?undefined:page.cursor;
    }while(cursor);
    return [category,Object.fromEntries(entries.map(e=>[e.id,e]))];
  }
  const catalog={};
  // Start chart read in parallel with category discovery.
  const chartPending=env.EDITOR_DRAFTS.get('type-chart-draft','json');
  for(let offset=0;offset<RELEASE_CATEGORIES.length;offset+=3){
    const batch=await Promise.all(RELEASE_CATEGORIES.slice(offset,offset+3).map(readCategory));
    for(const [category,entries] of batch)catalog[category]=entries;
  }
  const chartDraft=await chartPending;
  return {catalog,chart:chartDraft?.chart||chartDraft};
}
async function releaseRegression(env,catalog,chart){
  const tests=(await env.EDITOR_DRAFTS.get('alpha04:regression-tests:v1','json'))||[];
  const results=[];
  for(const test of tests.slice(0,10)){
    try{results.push(runRegressionCase(test,catalog,chart));}
    catch(e){results.push({name:test.name,passed:false,error:String(e.message||e)});}
  }
  return {passed:results.every(t=>t.passed)&&tests.length<=10,count:results.length,remaining:Math.max(0,tests.length-10),results};
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    // API privada del editor.
    if (url.pathname.startsWith("/editor-api/")) {
      if (request.method === "OPTIONS") {
        return privateJson({
          error: "Método no permitido."
        }, 405);
      }

      const identity = await verifyEditorAccess(request, env);

      if (!identity) {
        return privateJson({
          ok: false,
          error: "Acceso no autorizado."
        }, 401);
      }

      if (!env.EDITOR_DRAFTS) {
        return privateJson({
          ok: false,
          error: "Almacenamiento no conectado."
        }, 500);
      }

      if(url.pathname==='/editor-api/beta-assets'||url.pathname.startsWith('/editor-api/beta-assets/'))return await betaAssetsEditorApi(request,env,url);
      if(url.pathname==='/editor-api/menu-scenes'||url.pathname.startsWith('/editor-api/menu-scenes/'))return await menuScenesEditorApi(request,env,url);

      // El panel de monitoreo sólo es accesible tras verificar Cloudflare Access.
      if(url.pathname.startsWith('/editor-api/monitor/')){
        const suffix=url.pathname.slice('/editor-api/monitor/'.length);
        if(request.method!=='GET'||(!['summary','ws','profiles'].includes(suffix)&&!/^(?:profile\/[a-z0-9]{8})$/.test(suffix)))return privateJson({error:'Ruta o método inválido.'},405);
        if(!env.MAIN_MONITOR||!env.UD_MONITOR_SECRET||String(env.UD_MONITOR_SECRET).length<32)return privateJson({error:'Monitoreo no configurado: servicio MAIN_MONITOR y secreto UD_MONITOR_SECRET requeridos.'},503);
        if(suffix==='ws'&&request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return privateJson({error:'Se requiere WebSocket.'},426);
        const target=new URL('https://main.internal/api/internal-monitor/'+suffix);
        if(suffix==='profiles'){for(const key of ['cursor','q'])if(url.searchParams.has(key))target.searchParams.set(key,url.searchParams.get(key));}
        const headers=new Headers({'X-UD-Monitor-Secret':env.UD_MONITOR_SECRET});
        if(suffix==='ws'){headers.set('Upgrade','websocket');headers.set('Connection','Upgrade');}
        try{return await env.MAIN_MONITOR.fetch(new Request(target,{method:'GET',headers}));}
        catch(e){return privateJson({error:'No se pudo contactar con el Worker Main: '+String(e.message||e)},502);}
      }

      // Comprobar conexión del editor.
      if (url.pathname === "/editor-api/status") {
        if (request.method !== "GET") {
          return privateJson({
            error: "Método no permitido."
          }, 405);
        }

        return privateJson({
          ok: true,
          editor: "Universal Duels",
          draftsConnected: true,
          publicationMode: "manual"
        });
      }


      // Sprites de tipos: recursos privados independientes de los sprites de entidades.
      // Se permite reemplazarlos expresamente; no se alteran los valores de la tabla.
      const typeIds = new Set(["fuego","planta","roca","hielo","rayo","metal","guerra","mente","encanto","espectro","divinidad","luz","oscuridad","viento","dragon","agua","veneno","tecnologia","agilidad","valor"]);
      if (url.pathname === "/editor-api/type-icons" && request.method === "GET") {
        if (!env.EDITOR_SPRITES) return privateJson({error:"Almacenamiento R2 no conectado."},500);
        const objects = await env.EDITOR_SPRITES.list({prefix:"type-icons/",limit:100});
        return privateJson({ok:true,types:objects.objects.map(o=>o.key.slice(11).replace(/\.png$/,"" )).filter(id=>typeIds.has(id))});
      }
      const iconMatch=url.pathname.match(/^\/editor-api\/type-icons\/([a-z]+)$/);
      if(iconMatch){
        const id=iconMatch[1];if(!typeIds.has(id))return privateJson({error:"Tipo desconocido."},400);
        if(!env.EDITOR_SPRITES)return privateJson({error:"Almacenamiento R2 no conectado."},500);
        const key=`type-icons/${id}.png`;
        if(request.method==="GET"){
          const obj=await env.EDITOR_SPRITES.get(key);if(!obj)return privateJson({error:"Sprite no encontrado."},404);
          return new Response(obj.body,{headers:{"Content-Type":"image/png","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
        }
        if(request.method==="PUT"){
          if(request.headers.get("Origin")!==url.origin)return privateJson({error:"Origen no autorizado."},403);
          if(!(request.headers.get("Content-Type")||"").toLowerCase().startsWith("image/png"))return privateJson({error:"Solo PNG."},415);
          const length=Number(request.headers.get("Content-Length")||0);if(length>2*1024*1024)return privateJson({error:"PNG demasiado grande."},413);
          const bytes=await request.arrayBuffer();if(!bytes.byteLength||bytes.byteLength>2*1024*1024)return privateJson({error:"El PNG debe pesar entre 1 byte y 2 MB."},413);
          const sig=new Uint8Array(bytes).slice(0,8);if(![137,80,78,71,13,10,26,10].every((x,i)=>sig[i]===x))return privateJson({error:"Firma PNG inválida."},415);
          await env.EDITOR_SPRITES.put(key,bytes,{httpMetadata:{contentType:"image/png"}});
          return privateJson({ok:true,type:id,message:"Sprite guardado."});
        }
        return privateJson({error:"Método no permitido."},405);
      }

      // Imágenes de guía: borradores privados en R2, jamás se publican solas.
      const tutorialImage=url.pathname.match(/^\/editor-api\/tutorial-images\/([a-z0-9-]{1,60})$/);
      if(tutorialImage){
        if(!env.EDITOR_SPRITES)return privateJson({error:'R2 no conectado.'},503);
        const id=tutorialImage[1],key=`tutorial/${id}.png`;
        if(request.method==='GET'){
          const object=await env.EDITOR_SPRITES.get(key);
          return object?new Response(object.body,{headers:{'Content-Type':'image/png','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}}):privateJson({error:'Imagen no encontrada.'},404);
        }
        if(request.method!=='PUT')return privateJson({error:'Método no permitido.'},405);
        if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
        if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('image/png'))return privateJson({error:'Solo imágenes PNG.'},415);
        const raw=await request.arrayBuffer();const sig=new Uint8Array(raw).slice(0,8);
        if(!raw.byteLength||raw.byteLength>2*1024*1024||![137,80,78,71,13,10,26,10].every((x,i)=>sig[i]===x))return privateJson({error:'PNG inválido o mayor a 2 MB.'},413);
        await env.EDITOR_SPRITES.put(key,raw,{httpMetadata:{contentType:'image/png'}});
        return privateJson({ok:true,imageId:id});
      }

      // Estudio de interfaz: borrador privado, textos y orden de paneles seguros.
      if(url.pathname==='/editor-api/ui-layout'&&['GET','PUT'].includes(request.method)){
        if(!env.EDITOR_DRAFTS)return privateJson({error:'KV privado no conectado.'},503);
        if(request.method==='GET')return privateJson({ok:true,layout:await env.EDITOR_DRAFTS.get('alpha04:ui-layout:v1','json')||{}});
        if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
        const raw=await request.text();if(raw.length>1500000)return privateJson({error:'Configuración demasiado grande.'},413);
        let data;try{data=JSON.parse(raw);}catch{return privateJson({error:'JSON inválido.'},400);}
        const allowed=['brand','subtitle','createTitle','roomTitle','battleTitle','tutorialTitle','battleMoveLabel','battleSwitchLabel','battleInfoLabel','battleLogLabel','battlePlayerEffects','battleEnemyEffects','battleTypesLabel','battleSurrender','battleSpeedLabel','battleSpeedNormal','battleSpeedFast','battleSpeedDouble','battleMoveHint','battleWaiting','battleReplacement','battleFinished','battleMoveInfoLabel','battleSwitchActionLabel'];
        if(!data||typeof data!=='object'||Array.isArray(data))return privateJson({error:'Configuración inválida.'},400);
        const labels={};for(const key of allowed)if(data.labels?.[key]!==undefined){const v=data.labels[key];if(typeof v!=='string'||v.length>160||/[<>]/.test(v))return privateJson({error:'Texto inválido: '+key},400);labels[key]=v;}
        const sections=['home','lobby','battleView'];let order=sections;
        if(data.order!==undefined){if(!Array.isArray(data.order)||data.order.length!==3||new Set(data.order).size!==3||data.order.some(x=>!sections.includes(x)))return privateJson({error:'Orden inválido.'},400);order=data.order;}
        const toolKeys=['player','enemy','environment','types','log'];let toolbar=toolKeys;if(data.toolbar!==undefined){if(!Array.isArray(data.toolbar)||data.toolbar.length!==toolKeys.length||new Set(data.toolbar).size!==toolKeys.length||data.toolbar.some(x=>!toolKeys.includes(x)))return privateJson({error:'Barra de combate inválida.'},400);toolbar=data.toolbar;}const opts=data.options||{};if(typeof opts!=='object'||Array.isArray(opts)||Object.keys(opts).some(x=>!['showMoveType','showMoveCategory','showMoveStab','showMoveAffinity'].includes(x))||Object.values(opts).some(x=>typeof x!=='boolean'))return privateJson({error:'Opciones de movimientos inválidas.'},400);const previousNarrator=await env.EDITOR_DRAFTS.get('alpha04:ui-layout:v1','json');const narratorRules=data.narratorRules??previousNarrator?.narratorRules??[];
        if(!Array.isArray(narratorRules)||narratorRules.length>3000||narratorRules.some(r=>!r||typeof r!=='object'||typeof r.pattern!=='string'||typeof r.replacement!=='string'||!r.pattern.trim()||r.pattern.length>240||r.replacement.length>360||/[<>]/.test(r.pattern+r.replacement)))return privateJson({error:'Plantillas del narrador inválidas (máximo 3000).'},400);
        const previousOval=previousNarrator?.fieldOval||{};
        const incomingOval=data.fieldOval??previousOval;
        if(!incomingOval||typeof incomingOval!=='object'||Array.isArray(incomingOval)||Object.keys(incomingOval).some(k=>!['x','y','width','height'].includes(k))||Object.values(incomingOval).some(v=>typeof v!=='number'||!Number.isFinite(v)||v<0||v>100))return privateJson({error:'Óvalo del campo inválido.'},400);
        const fieldOval=Object.fromEntries([['x',1],['y',8],['width',98],['height',41]].map(([k,v])=>[k,incomingOval[k]??v]));
        const layout={labels,order,toolbar,options:opts,fieldOval,narratorRules:narratorRules.map(r=>({pattern:r.pattern,replacement:r.replacement}))};await env.EDITOR_DRAFTS.put('alpha04:ui-layout:v1',JSON.stringify(layout));
        return privateJson({ok:true,layout,message:'Borrador guardado. Publicar con Cargar parche.'});
      }

      // Bibliotecas musicales: borrador KV y MP3 privados R2, publicación manual.
      const playlistMatch=url.pathname.match(/^\/editor-api\/music-playlists\/(lobby|battle)$/);
      if(playlistMatch){
        if(!env.EDITOR_DRAFTS||!env.EDITOR_SPRITES)return privateJson({error:'Faltan bindings de música.'},503);
        const mode=playlistMatch[1],key='alpha05:music-playlist:'+mode;
        if(request.method==='GET')return privateJson({ok:true,tracks:await env.EDITOR_DRAFTS.get(key,'json')||[]});
        if(request.method==='PUT'){
          if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
          const body=await request.json().catch(()=>null),tracks=body?.tracks;
          if(!Array.isArray(tracks)||tracks.length>5000||tracks.some(t=>!t||typeof t.id!=='string'||!new RegExp('^[a-z0-9]+(?:-[a-z0-9]+)*$').test(t.id)||t.id.length>90||typeof t.name!=='string'||t.name.length>120)||new Set(tracks.map(t=>t.id)).size!==tracks.length)return privateJson({error:'Lista de pistas inválida.'},400);
          for(const track of tracks)if(!await env.EDITOR_SPRITES.head('audio/playlists/'+mode+'/'+track.id+'.mp3'))return privateJson({error:'Archivo MP3 no encontrado: '+track.id},400);
          await env.EDITOR_DRAFTS.put(key,JSON.stringify(tracks));return privateJson({ok:true,tracks});
        }
        return privateJson({error:'Método no permitido.'},405);
      }
      const playlistFile=url.pathname.match(/^\/editor-api\/music-files\/(lobby|battle)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
      if(playlistFile){
        if(!env.EDITOR_SPRITES)return privateJson({error:'R2 no conectado.'},503);
        const [,mode,id]=playlistFile,key='audio/playlists/'+mode+'/'+id+'.mp3';
        if(request.method==='GET'){const obj=await env.EDITOR_SPRITES.get(key);return obj?new Response(obj.body,{headers:{'Content-Type':'audio/mpeg','Cache-Control':'private, no-store'}}):privateJson({error:'No encontrado.'},404);}
        if(request.method==='PUT'){
          if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
          if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('audio/mpeg'))return privateJson({error:'Solo MP3.'},415);
          const data=await request.arrayBuffer(),b=new Uint8Array(data);
          if(!data.byteLength||data.byteLength>8*1024*1024)return privateJson({error:'MP3 máximo 8 MB.'},413);
          if(!((b[0]===73&&b[1]===68&&b[2]===51)||(b[0]===255&&(b[1]&224)===224)))return privateJson({error:'Cabecera MP3 inválida.'},415);
          await env.EDITOR_SPRITES.put(key,data,{httpMetadata:{contentType:'audio/mpeg'}});return privateJson({ok:true,id});
        }
        return privateJson({error:'Método no permitido.'},405);
      }

      // Biblioteca privada de audio: MP3 con límite estricto y publicación manual.
      const audioMatch=url.pathname.match(/^\/editor-api\/audio\/(global|scenarios)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
      if(audioMatch){
        if(!env.EDITOR_SPRITES)return privateJson({error:'R2 no conectado.'},503);
        const [,category,id]=audioMatch;
        const allowed=['lobby','battle','stat-up','stat-down','physical','special','status','portal-in','portal-out'];
        if(category==='global'&&!allowed.includes(id))return privateJson({error:'Audio global desconocido.'},400);
        const key=`audio/${category}/${id}.mp3`;
        if(request.method==='GET'){
          const obj=await env.EDITOR_SPRITES.get(key);
          return obj?new Response(obj.body,{headers:{'Content-Type':'audio/mpeg','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}}):privateJson({error:'Audio no encontrado.'},404);
        }
        if(request.method==='PUT'){
          if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
          if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('audio/mpeg'))return privateJson({error:'Solo MP3.'},415);
          const data=await request.arrayBuffer();
          if(!data.byteLength||data.byteLength>8*1024*1024)return privateJson({error:'Máximo 8 MB.'},413);
          const b=new Uint8Array(data),mp3=(b[0]===73&&b[1]===68&&b[2]===51)||(b[0]===255&&(b[1]&224)===224);
          if(!mp3)return privateJson({error:'Cabecera MP3 inválida.'},415);
          await env.EDITOR_SPRITES.put(key,data,{httpMetadata:{contentType:'audio/mpeg'}});
          return privateJson({ok:true,id,category});
        }
        return privateJson({error:'Método no permitido.'},405);
      }

      // Recursos visuales privados de climas y escenarios. Se guardan separados del JSON del catálogo.
      const environmentVisualMatch=url.pathname.match(/^\/editor-api\/environment-visuals\/(weathers|scenarios)\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
      if(environmentVisualMatch){
        const category=environmentVisualMatch[1],id=environmentVisualMatch[2];
        if(!env.EDITOR_SPRITES)return privateJson({error:"Almacenamiento R2 no conectado."},500);
        const key=`environment/${category}/${id}.png`;
        if(request.method==="GET"){
          const obj=await env.EDITOR_SPRITES.get(key);if(!obj)return privateJson({error:"Recurso visual no encontrado."},404);
          return new Response(obj.body,{headers:{"Content-Type":"image/png","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
        }
        if(request.method==="PUT"){
          if(request.headers.get("Origin")!==url.origin)return privateJson({error:"Origen no autorizado."},403);
          if(!(request.headers.get("Content-Type")||"").toLowerCase().startsWith("image/png"))return privateJson({error:"Solo PNG."},415);
          const bytes=await request.arrayBuffer();if(!bytes.byteLength||bytes.byteLength>4*1024*1024)return privateJson({error:"El PNG debe pesar entre 1 byte y 4 MB."},413);
          const sig=new Uint8Array(bytes).slice(0,8);if(![137,80,78,71,13,10,26,10].every((x,i)=>sig[i]===x))return privateJson({error:"Firma PNG inválida."},415);
          await env.EDITOR_SPRITES.put(key,bytes,{httpMetadata:{contentType:"image/png"}});
          return privateJson({ok:true,category,id,message:"Recurso visual guardado."});
        }
        return privateJson({error:"Método no permitido."},405);
      }

      // PNG cuadrado de consumibles: un único sprite independiente de las entidades.
      // Upload as a collection resource; don't route the POST through the private GET path.
      if(url.pathname==='/editor-api/item-sprites'&&request.method==='POST'){
        if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
        if(!env.EDITOR_SPRITES)return privateJson({error:'R2 privado EDITOR_SPRITES no conectado.'},503);
        const id=url.searchParams.get('id')||'';
        if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id)||id.length>60)return privateJson({error:'Identificador de sprite inválido.'},400);
        if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('image/png'))return privateJson({error:'Solo PNG.'},415);
        const bytes=new Uint8Array(await request.arrayBuffer());
        if(bytes.length<24||bytes.length>2*1024*1024)return privateJson({error:'PNG entre 24 bytes y 2 MB.'},413);
        if(![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v)||String.fromCharCode(...bytes.slice(12,16))!=='IHDR')return privateJson({error:'Cabecera PNG inválida.'},415);
        const dv=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),w=dv.getUint32(16),h=dv.getUint32(20);
        if(!w||w!==h||w>2048)return privateJson({error:'El sprite debe ser un PNG cuadrado de hasta 2048×2048.'},400);
        await env.EDITOR_SPRITES.put(`item-sprites/${id}.png`,bytes,{httpMetadata:{contentType:'image/png'}});
        return privateJson({ok:true,id,width:w,height:h});
      }
      if(url.pathname==='/editor-api/item-sprites'&&request.method==='GET'){
        if(!env.EDITOR_SPRITES)return privateJson({error:'R2 de sprites no conectado.'},503);
        const files=await env.EDITOR_SPRITES.list({prefix:'item-sprites/',limit:1000});
        const ids=files.objects.map(x=>x.key.slice('item-sprites/'.length).replace(/\.png$/,'')).filter(x=>/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(x));
        return privateJson({ok:true,ids,truncated:!!files.truncated});
      }
      const objectSpriteMatch=url.pathname.match(/^\/editor-api\/item-sprites\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
      if(objectSpriteMatch){
        if(!env.EDITOR_SPRITES)return privateJson({error:'R2 de sprites no conectado.'},503);
        const id=objectSpriteMatch[1];if(id.length>60)return privateJson({error:'ID demasiado largo.'},400);
        const key=`item-sprites/${id}.png`;
        if(request.method==='GET'){
          const asset=await env.EDITOR_SPRITES.get(key);if(!asset)return privateJson({error:'Sprite de consumible inexistente.'},404);
          return new Response(asset.body,{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
        }
        if(request.method==='PUT'){
          if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
          if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('image/png'))return privateJson({error:'Solo PNG.'},415);
          const bytes=new Uint8Array(await request.arrayBuffer());if(bytes.length<24||bytes.length>2*1024*1024)return privateJson({error:'PNG entre 24 bytes y 2 MB.'},413);
          if(![137,80,78,71,13,10,26,10].every((v,i)=>bytes[i]===v))return privateJson({error:'PNG inválido.'},415);
          const dv=new DataView(bytes.buffer),w=dv.getUint32(16),h=dv.getUint32(20);
          if(!w||w!==h||w>2048)return privateJson({error:'El sprite del consumible debe ser PNG cuadrado de hasta 2048×2048.'},400);
          await env.EDITOR_SPRITES.put(key,bytes,{httpMetadata:{contentType:'image/png'}});
          return privateJson({ok:true,id,width:w,height:h});
        }
        return privateJson({error:'Método no permitido.'},405);
      }

      // Velocidad individual editable sin volver a subir el GIF.
      const idleSpeedMatch=url.pathname.match(/^\/editor-api\/idle-gif-speed\/([a-z0-9]+(?:-[a-z0-9]+)*)$/);
      if(idleSpeedMatch){
        const id=idleSpeedMatch[1],key='catalog-v1:entities:'+id;
        const draft=await env.EDITOR_DRAFTS.get(key,'json');
        const published=!draft&&env.PUBLIC_CONTENT?await env.PUBLIC_CONTENT.get('public-v1:current','json'):null;
        const entry=draft||published?.catalog?.entities?.[id];
        if(!entry)return privateJson({error:'Personaje inexistente.'},404);
        if(request.method==='GET')return privateJson({ok:true,speed:Number(entry.definition?.idleGifSpeed??0.5)});
        if(request.method!=='PUT')return privateJson({error:'Método no permitido.'},405);
        if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
        const payload=await request.json().catch(()=>({}));const speed=Number(payload.speed);
        if(!Number.isFinite(speed)||speed<0.1||speed>4)return privateJson({error:'Velocidad entre ×0.1 y ×4.'},422);
        await env.EDITOR_DRAFTS.put(key,JSON.stringify({...entry,definition:{...entry.definition,idleGifSpeed:speed}}));
        return privateJson({ok:true,speed});
      }
      // GIF idle opcional por personaje y vista: almacenamiento privado.
      const idleMatch=url.pathname.match(/^\/editor-api\/idle-gifs\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(front|back)$/);
      if(idleMatch){
        if(!env.EDITOR_SPRITES)return privateJson({error:'R2 de sprites no conectado.'},503);
        const [,entityId,view]=idleMatch,key=`idle-gifs/${entityId}/${view}.gif`;
        if(request.method==='GET'){
          const object=await env.EDITOR_SPRITES.get(key);
          if(!object)return privateJson({error:'GIF no cargado.'},404);
          const speed=Number(url.searchParams.get('speed')||0.5);
          if(!Number.isFinite(speed)||speed<0.1||speed>4)return privateJson({error:'Velocidad inválida.'},422);
          const headers={'Content-Type':'image/gif','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
          // Uploaded GIFs are already normalized to x0.5; avoid a full decode/encode.
          if(speed===0.5)return new Response(object.body,{headers});
          const cacheKey=key+'|'+speed,etag=object.httpEtag||object.etag||'';
          let bytes=etag?cachedResizedGif(cacheKey,etag):null;
          if(!bytes){const processed=slowGif(await object.arrayBuffer(),0.5/speed);bytes=processed.bytes;if(etag)saveResizedGif(cacheKey,etag,bytes);}
          return new Response(bytes,{headers});
        }
        if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
        if(request.method==='DELETE'){await env.EDITOR_SPRITES.delete(key);await env.EDITOR_SPRITES.put(`idle-gifs/disabled/${entityId}/${view}`,new Uint8Array([1]));return privateJson({ok:true});}
        if(request.method!=='PUT')return privateJson({error:'Método no permitido.'},405);
        if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('image/gif'))return privateJson({error:'Se requiere un GIF.'},415);
        const raw=new Uint8Array(await request.arrayBuffer());
        if(raw.length<20||raw.length>25*1024*1024)return privateJson({error:'GIF fuera del límite de 25 MB.'},413);
        let processed;try{processed=slowGif(raw,2);}catch(e){return privateJson({error:e.message},400);}
        await env.EDITOR_SPRITES.put(key,processed.bytes,{httpMetadata:{contentType:'image/gif'}});await env.EDITOR_SPRITES.delete(`idle-gifs/disabled/${entityId}/${view}`);
        return privateJson({ok:true,entityId,view,frames:processed.frames,speed:0.5});
      }

      // Subir imagen original de una entidad.
if (
  url.pathname === "/editor-api/sprites" &&
  request.method === "POST"
) {
  if (!env.EDITOR_SPRITES) {
    return privateJson({
      error: "El almacenamiento de sprites no está conectado."
    }, 500);
  }

  const origin = request.headers.get("Origin");

  if (origin !== url.origin) {
    return privateJson({
      error: "Origen no autorizado."
    }, 403);
  }

  const contentType = request.headers.get("Content-Type") || "";

  if (!contentType.toLowerCase().startsWith("image/png")) {
    return privateJson({
      error: "Solo se permiten archivos PNG."
    }, 415);
  }

  const maxSize = 2 * 1024 * 1024;
  const bytes = await request.arrayBuffer();

  if (bytes.byteLength === 0 || bytes.byteLength > maxSize) {
    return privateJson({
      error: "El PNG debe pesar entre 1 byte y 2 MB."
    }, 413);
  }

  const signature = new Uint8Array(bytes).slice(0, 8);
  const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];

  if (!pngSignature.every((value, i) => signature[i] === value)) {
    return privateJson({
      error: "El archivo no es un PNG válido."
    }, 415);
  }

    // Identificador elegido por el usuario.
  const spriteId = url.searchParams.get("id") || "";

  // Solo letras minúsculas, números y guiones.
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(spriteId) ||
      spriteId.length > 60) {
    return privateJson({
      error: "Usá entre 1 y 60 caracteres: letras minúsculas, números y guiones."
    }, 400);
  }

  const key = `drafts/${spriteId}.png`;

  // Evitar reemplazar un sprite existente.
  const existing = await env.EDITOR_SPRITES.head(key);

  if (existing) {
    return privateJson({
      error: "Ya existe un sprite con ese identificador."
    }, 409);
  }

  await env.EDITOR_SPRITES.put(key, bytes, {
    httpMetadata: {
      contentType: "image/png"
    }
  });

  return privateJson({
    ok: true,
    spriteId,
    message: "Sprite original guardado como borrador."
  });
}
// Consultar un sprite privado guardado en R2.
if (
  url.pathname.startsWith("/editor-api/sprites/") &&
  request.method === "GET"
) {
  if (!env.EDITOR_SPRITES) {
    return privateJson({
      error: "Almacenamiento de sprites no conectado."
    }, 500);
  }

  const spriteId = url.pathname.slice(
    "/editor-api/sprites/".length
  );

    if (
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(spriteId) ||
    spriteId.length > 60
  ) {
      
    return privateJson({
      error: "Identificador inválido."
    }, 400);
  }

  const object = await env.EDITOR_SPRITES.get(
    `drafts/${spriteId}.png`
  );

  if (!object) {
    return privateJson({
      error: "Sprite no encontrado."
    }, 404);
  }

  return new Response(object.body, {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}      

      // ========================================
      // TABLA DE TIPOS
      // ========================================

      const TYPES = [
        "fuego",
        "planta",
        "roca",
        "hielo",
        "rayo",
        "metal",
        "guerra",
        "mente",
        "encanto",
        "espectro",
        "divinidad",
        "luz",
        "oscuridad",
        "viento",
        "dragon",
        "agua",
        "veneno",
        "tecnologia",
        "agilidad",
        "valor"
      ];

      const TYPE_VALUES = [
        "neutral",
        "ineficaz",
        "eficaz",
        "inmune"
      ];

      // Crear tabla inicialmente neutral.
      function createDefaultTypeChart() {
        const chart = {};

        for (const attackType of TYPES) {
          chart[attackType] = {};

          for (const defenseType of TYPES) {
            chart[attackType][defenseType] = "neutral";
          }
        }

        return chart;
      }

      // Simulación de combate exclusivamente privada y sin escrituras.
      if ((url.pathname === "/editor-api/simulate" || url.pathname === "/editor-api/simulate-step") && request.method === "POST") {
        if (request.headers.get("Origin") !== url.origin) return privateJson({error:"Origen no autorizado."},403);
        let input;
        try { const raw=await request.text(); if(raw.length>400000) return privateJson({error:"Solicitud demasiado grande."},413); input=JSON.parse(raw); }
        catch { return privateJson({error:"Solicitud inválida."},400); }
        const idPattern=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
        if (!idPattern.test(input?.left||"") || !idPattern.test(input?.right||"")) return privateJson({error:"Elegí dos entidades válidas."},400);
        const allIds=[...(Array.isArray(input.leftTeam)?input.leftTeam:[input.left]),...(Array.isArray(input.rightTeam)?input.rightTeam:[input.right])];
        if(allIds.length>16||allIds.some(id=>!idPattern.test(id||"")))return privateJson({error:"Equipo inválido."},400);
        const ids={entities:[...new Set(allIds)],moves:[],abilities:[],effects:[]};
        const catalog={entities:{},moves:{},abilities:{},effects:{},statuses:{},weathers:{},fields:{},scenarios:{},items:{}};
        async function get(category,id) {
          if (!idPattern.test(id||"")) throw Error("Referencia inválida: "+id);
          if (catalog[category][id]) return catalog[category][id];
          const entry=await env.EDITOR_DRAFTS.get(`catalog-v1:${category}:${id}`,"json");
          if(!entry) throw Error("No existe "+category+" / "+id);
          catalog[category][id]=entry; return entry;
        }
        try {
          for (const id of ids.entities) {
            const e=await get("entities",id),d=e.definition;
            for(const mid of [...(d.moveIds||[]),d.uniqueMoveId]) await get("moves",mid);
            for(const aid of [d.globalAbilityId,d.uniqueAbilityId]) await get("abilities",aid);
          }
          for(const id of [...new Set([...(input.leftItems||[]),...(input.rightItems||[])])])await get('items',id);
          // Efectos reutilizados: profundidad de referencia acotada.
          let pending=[...Object.values(catalog.moves),...Object.values(catalog.abilities),...Object.values(catalog.items)];
          for(let depth=0;depth<5;depth++) {
            const next=[];
            for(const entry of pending) for(const rule of entry.definition.rules||[]) if(rule.action?.type==="apply_effect") {
              const eid=rule.action.value;
              if(!catalog.effects[eid]) next.push(await get("effects",eid));
            }
            pending=next;if(!next.length)break;
          }
          // Cargar los entornos referenciados por habilidades/ataques/efectos.
          const seen=new Set();
          for(const [category,id] of [['weathers',input.weather],['fields',input.field],['scenarios',input.scenario]])if(id)await get(category,id);
          for(const category of ['moves','abilities','effects','items'])for(const entry of Object.values(catalog[category]))for(const rule of entry.definition.rules||[]){
            const envCategory={set_weather:'weathers',set_field:'fields',set_scenario:'scenarios'}[rule.action?.type];
            if(envCategory&&rule.action.value){const key=envCategory+':'+rule.action.value;if(!seen.has(key)){seen.add(key);await get(envCategory,rule.action.value);}}
            if(rule.action?.type==='apply_status'&&rule.action.value){const key='statuses:'+rule.action.value;if(!seen.has(key)){seen.add(key);await get('statuses',rule.action.value);}}
          }
          const chart=await env.EDITOR_DRAFTS.get("type-chart-draft","json");
          const typeChart=chart?.chart||chart,turns=(input.turns===undefined||input.turns===null||input.turns==='')?10:Math.min(50,Math.max(0,Number(input.turns)));
          const resume=url.pathname.endsWith('simulate-step')&&input.checkpoint&&typeof input.checkpoint==='object'?input.checkpoint:null;
          // El Laboratorio avanza por checkpoint como Entrenamiento, en lugar de
          // repetir todos los turnos y reactivar efectos de rondas anteriores.
          if(resume&&(turns!==resume.round&&turns!==resume.round+1))return privateJson({error:'Avance del Laboratorio fuera de secuencia.'},409);
          const leftOrders=Array.isArray(input.leftOrders)?structuredClone(input.leftOrders):[];
          const rightOrders=Array.isArray(input.rightOrders)?structuredClone(input.rightOrders):[];
          const lastState=input.lastState;
          if(resume&&turns===resume.round+1&&lastState&&lastState.rounds===resume.round){
            for(const [mode,side,orders] of [[input.modeLeft,'left',leftOrders],[input.modeRight,'right',rightOrders]]){
              if(mode!=='auto')continue;
              orders[turns-1]=choosePracticeActions({battle:lastState,catalog,chart:typeChart,side,difficulty:'advanced'});
            }
          }
          const isReplacement=!!resume&&turns===resume.round;
          const result=simulate({left:input.left,right:input.right,catalog,chart:typeChart,turns,randomTape:resume?[]:input.randomTape||[],weather:input.weather||"",field:input.field||"",scenario:input.scenario||"",leftMove:input.leftMove||"",rightMove:input.rightMove||"",leftTeam:input.leftTeam,rightTeam:input.rightTeam,leftItems:input.leftItems||[],rightItems:input.rightItems||[],leftOrders,rightOrders,leftReplacements:input.leftReplacements||[],rightReplacements:input.rightReplacements||[],mode:input.mode==='doubles'?'doubles':'singles',resume,replacementsOnly:isReplacement,includeCheckpoint:url.pathname.endsWith('simulate-step'),autoResolveSwitchSides:[...(input.modeLeft==='auto'?['left']:[]),...(input.modeRight==='auto'?['right']:[])]});
          return privateJson({...result,usedOrders:{left:leftOrders[turns-1]||null,right:rightOrders[turns-1]||null}});
        } catch(e) { return privateJson({error:String(e.message||e)},400); }
      }

      // Memoria privada del diseño de personajes. Solo aprende tras aprobación explícita.
      if(url.pathname==='/editor-api/ai-memory' && request.method==='GET'){
        try{
          const [generations,examples]=await Promise.all([listAIGenerations(env.EDITOR_DRAFTS),listApprovedAIMemories(env.EDITOR_DRAFTS)]);
          return privateJson({ok:true,generations,approvedCount:examples.length});
        }catch(e){return privateJson({error:String(e.message||e)},500);}
      }
      const memoryMatch=url.pathname.match(/^\/editor-api\/ai-memory\/([0-9a-f-]{36})(?:\/(approve))?$/i);
      if(memoryMatch){
        const [,id,action]=memoryMatch;
        if(request.method!=='GET'&&request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
        try{
          if(request.method==='GET'&&!action)return privateJson({ok:true,...await previewAIGeneration(env.EDITOR_DRAFTS,id)});
          if(request.method==='POST'&&action==='approve'){
            const raw=await request.text();if(raw.length>2000)return privateJson({error:'Comentarios demasiado largos.'},413);
            const body=JSON.parse(raw||'{}');
            return privateJson({ok:true,...await approveAIGeneration(env.EDITOR_DRAFTS,id,{feedback:body.feedback||''})});
          }
          if(request.method==='DELETE'&&!action){await deleteAIGeneration(env.EDITOR_DRAFTS,id);return privateJson({ok:true});}
          return privateJson({error:'Método no permitido.'},405);
        }catch(e){return privateJson({error:String(e.message||e)},400);}
      }

      // Generación ASISTIDA: nunca guarda ni publica. Requiere Cloudflare Access,
      // Origin local y un secreto privado que no se envía al navegador.
      if(url.pathname==='/editor-api/ai-character' && request.method==='GET'){
        return privateJson({ok:true,configured:!!env.UD_AI_API_KEY,provider:'OpenAI Responses + búsqueda web',publicationMode:'manual'});
      }
      if(url.pathname==='/editor-api/ai-character' && request.method==='POST'){
        if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
        if(!env.UD_AI_API_KEY)return privateJson({error:'IA no configurada. Agregá el Secret UD_AI_API_KEY solo al Worker Editor.'},503);
        let body;try{const raw=await request.text();if(raw.length>5000)return privateJson({error:'Solicitud demasiado grande.'},413);body=JSON.parse(raw);}catch{return privateJson({error:'Solicitud inválida.'},400);}
        const name=String(body?.name||''),spriteId=String(body?.spriteId||'');
        if(!name.trim()||!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(spriteId)||spriteId.length>60)return privateJson({error:'Nombre y sprite ID obligatorios.'},400);
        if(!env.EDITOR_SPRITES)return privateJson({error:'Falta R2 privado.'},503);
        const stored=await env.EDITOR_SPRITES.head('drafts/'+spriteId+'.png');
        if(!stored)return privateJson({error:'Primero subí el sprite desde Inicio y sprites y escribí su ID. No se encontró: '+spriteId},400);
        try{
          const draft=await readFullDraftCatalog(env.EDITOR_DRAFTS,RELEASE_CATEGORIES);
          // Leer catálogo íntegro: versión pública + TODOS los borradores privados.
          // Si hay duplicados, la edición privada más reciente prevalece.
          const published=env.PUBLIC_CONTENT?await env.PUBLIC_CONTENT.get('public-v1:current','json'):null;
          const {catalog,chart:storedChart}=mergePublishedAndDraftCatalog(published,draft,RELEASE_CATEGORIES);
          const chart=storedChart||createDefaultTypeChart();
          const examples=await listApprovedAIMemories(env.EDITOR_DRAFTS);
          const spriteObject=await env.EDITOR_SPRITES.get('drafts/'+spriteId+'.png');
          if(!spriteObject||spriteObject.size>2*1024*1024)return privateJson({error:'Sprite no disponible o demasiado grande para IA.'},400);
          const imageBytes=new Uint8Array(await spriteObject.arrayBuffer());
          let binary='';for(let i=0;i<imageBytes.length;i+=32768)binary+=String.fromCharCode(...imageBytes.subarray(i,i+32768));
          const spriteDataUrl='data:image/png;base64,'+btoa(binary);
          const proposal=await generateAICharacter({name,spriteId,notes:String(body?.notes||''),catalog,chart,approvedExamples:learningContext(examples),apiKey:env.UD_AI_API_KEY,spriteDataUrl});
          // La IA no toca el catálogo. Solo se archiva una propuesta original privada
          // para poder contrastarla posteriormente con las correcciones aprobadas.
          const generation=await recordAIGeneration(env.EDITOR_DRAFTS,{proposal,characterName:name,catalogCounts:getAICatalogCounts(catalog)});
          return privateJson({ok:true,proposal,generationId:generation.id,catalogCounts:getAICatalogCounts(catalog),approvedExamplesUsed:examples.length});
        }catch(error){return privateJson({error:'No se pudo generar un borrador válido: '+String(error.message||error).slice(0,300)},422);}
      }

      if(url.pathname==='/editor-api/idle-gif-entities'&&request.method==='GET'){
        const page=await env.EDITOR_DRAFTS.list({prefix:'catalog-v1:entities:',limit:1000});
        const drafts=await Promise.all(page.keys.map(k=>env.EDITOR_DRAFTS.get(k.name,'json')));
        const published=env.PUBLIC_CONTENT?await env.PUBLIC_CONTENT.get('public-v1:current','json'):null;
        const entries={...(published?.catalog?.entities||{}),...Object.fromEntries(drafts.filter(Boolean).map(e=>[e.id,e]))};
        return privateJson({ok:true,entries:Object.values(entries).map(e=>({id:e.id,name:e.name})).filter(e=>e.id).sort((a,b)=>a.name.localeCompare(b.name,'es'))});
      }
      // Catálogo privado de contenido. No ejecuta mecánicas en combate.
      const CATALOG_CATEGORIES = ["effects", "moves", "abilities", "entities", "weathers", "fields", "scenarios", "statuses", "tags", "tutorial", "items"];
      const catalogMatch = url.pathname.match(/^\/editor-api\/catalog\/([a-z]+)(?:\/([a-z0-9]+(?:-[a-z0-9]+)*))?$/);
      if (catalogMatch) {
        const category = catalogMatch[1];
        const id = catalogMatch[2];
        if (!CATALOG_CATEGORIES.includes(category)) return privateJson({ error: "Categoría inválida." }, 404);
        const prefix = `catalog-v1:${category}:`;
        if (request.method === "GET" && !id) {
          const listed = await env.EDITOR_DRAFTS.list({ prefix, limit: 1000 });
          const entries = await Promise.all(listed.keys.map(async key => env.EDITOR_DRAFTS.get(key.name, "json")));
          return privateJson({ ok: true, entries: entries.filter(Boolean), cursor: listed.list_complete ? null : listed.cursor });
        }
        if (request.method === "GET" && id) {
          const entry = await env.EDITOR_DRAFTS.get(prefix + id, "json");
          return entry ? privateJson({ ok: true, entry }) : privateJson({ error: "No encontrado." }, 404);
        }
        if (request.method === "PUT" && id) {
          if (request.headers.get("Origin") !== url.origin) return privateJson({ error: "Origen no autorizado." }, 403);
          const raw = await request.text();
          if (raw.length > 60000) return privateJson({ error: "Contenido demasiado grande." }, 413);
          let body;
          try { body = JSON.parse(raw); } catch { return privateJson({ error: "JSON inválido." }, 400); }
          if (!body || typeof body !== "object" || Array.isArray(body) || typeof body.name !== "string" || !body.name.trim() || body.name.length > 100 || typeof body.description !== "string" || body.description.length > 2000 || !body.definition || typeof body.definition !== "object" || Array.isArray(body.definition)) {
            return privateJson({ error: "Se requiere nombre, descripción y definición como objeto." }, 400);
          }
          // Validaciones de referencias y rangos del editor, sin modificar balance.
          const d=body.definition;
          try { validateDefinition(category,d); } catch (error) { return privateJson({error:error.message},400); }
          const slug=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
          const allTypes=["neutral","fuego","planta","roca","hielo","rayo","metal","guerra","mente","encanto","espectro","divinidad","luz","oscuridad","viento","dragon","agua","veneno","tecnologia","agilidad","valor"];
          if (category === "moves") {
            if (!allTypes.includes(d.type)||!["physical","special","status"].includes(d.category)||!Number.isFinite(d.power)||d.power<0||d.power>500||!Number.isFinite(d.accuracy)||d.accuracy<0||d.accuracy>100||!Number.isFinite(d.criticalChance)||d.criticalChance<0||d.criticalChance>50||!Number.isInteger(d.priority)||d.priority< -5||d.priority>5) return privateJson({error:"Tipo, categoría, potencia, precisión, crítico o prioridad inválidos."},400);
          }
          if (category === "entities") {
            if(!Array.isArray(d.types)||d.types.length<1||d.types.length>3||new Set(d.types).size!==d.types.length||d.types.some(t=>!allTypes.includes(t)))return privateJson({error:"Se requieren 1–3 tipos distintos y válidos."},400);
            for(const stat of ["hp","attack","defense","specialAttack","specialDefense","speed"]){const max=stat==="hp"?1000:200;if(!Number.isInteger(d[stat])||d[stat]<0||d[stat]>max)return privateJson({error:"Estadística inválida: "+stat+" (PS 0–1000; demás 0–200)."},400);} if(["attack","defense","specialAttack","specialDefense","speed"].reduce((n,k)=>n+d[k],0)>1000)return privateJson({error:"Las cinco estadísticas base no pueden superar 1000 en total."},400);
            if(!Array.isArray(d.moveIds)||d.moveIds.length!==3||new Set([...d.moveIds,d.uniqueMoveId]).size!==4)return privateJson({error:"Se requieren tres ataques globales y uno exclusivo, todos distintos."},400);
            for(const [kind,ids] of [["moves",[...d.moveIds,d.uniqueMoveId]],["abilities",[d.globalAbilityId,d.uniqueAbilityId]]])for(const ref of ids) {
              if(!slug.test(ref||""))return privateJson({error:"Referencia inválida: "+ref},400);
              const found=await env.EDITOR_DRAFTS.get(`catalog-v1:${kind}:${ref}`,"json");
              if(!found)return privateJson({error:`Falta ${kind} / ${ref}. Guardalo antes de crear la entidad.`},400);
              const expected = kind==='moves' ? (ref===d.uniqueMoveId?'unique':'global') : (ref===d.uniqueAbilityId?'unique':'global');
              if(found.definition.kind!==expected) return privateJson({error:`${kind} / ${ref}: la clase debe ser ${expected}.`},400);
            }
            if(d.spriteId && !slug.test(d.spriteId))return privateJson({error:"ID de sprite inválido."},400);
          }
          if(Array.isArray(d.rules))for(const rule of d.rules) {
            if(!Number.isFinite(rule.chance??100)||(rule.chance??100)<0||(rule.chance??100)>100||!Number.isFinite(rule.duration??0)||(rule.duration??0)<0||!Number.isFinite(rule.limit??0)||(rule.limit??0)<0)return privateJson({error:"Probabilidad, duración o límite inválidos."},400);
            if(rule.action?.type==="apply_effect" && rule.action.value && !await env.EDITOR_DRAFTS.get(`catalog-v1:effects:${rule.action.value}`,"json"))return privateJson({error:"Guardá primero el efecto "+rule.action.value},400);
          }
          const entry = { id, category, name: body.name.trim(), description: body.description, definition: body.definition, updatedAt: new Date().toISOString() };
          await env.EDITOR_DRAFTS.put(prefix + id, JSON.stringify(entry));
          return privateJson({ ok: true, entry });
        }
        if (request.method === "DELETE" && id) {
          if (request.headers.get("Origin") !== url.origin) return privateJson({ error: "Origen no autorizado." }, 403);
          await env.EDITOR_DRAFTS.delete(prefix + id);
          return privateJson({ ok: true });
        }
        return privateJson({ error: "Método no permitido." }, 405);
      }

      // Recuperar tabla privada.
      if (
        url.pathname === "/editor-api/type-chart" &&
        request.method === "GET"
      ) {
        const saved = await env.EDITOR_DRAFTS.get(
          "type-chart-draft",
          "json"
        );

        // Compatibilidad: conservar las relaciones guardadas cuando el tipo
        // antes llamado "aire" pasa a llamarse "viento".
        const chart = createDefaultTypeChart();
        if (saved?.chart) {
          for (const attack of TYPES) {
            for (const defense of TYPES) {
              const oldAttacks=[attack,attack==='viento'?'aire':attack,attack==='valor'?'espiritu':attack];
              const oldDefenses=[defense,defense==='viento'?'aire':defense,defense==='valor'?'espiritu':defense];
              let value;for(const oa of oldAttacks){for(const od of oldDefenses){value ??= saved.chart[oa]?.[od];}}
              if (TYPE_VALUES.includes(value)) chart[attack][defense] = value;
            }
          }
        }
        // No reescribir KV en GET: se migra al guardar el siguiente cambio.
        return privateJson({
          ok: true,
          types: TYPES,
          chart,
          updatedAt: saved?.updatedAt || null
        });
      }

      // Guardar tabla privada.
      if (
        url.pathname === "/editor-api/type-chart" &&
        request.method === "PUT"
      ) {
        if (request.headers.get("Origin") !== url.origin) {
          return privateJson({
            error: "Origen no autorizado."
          }, 403);
        }

        let body;

        try {
          body = await request.json();
        } catch {
          return privateJson({
            error: "JSON inválido."
          }, 400);
        }

        const chart = body?.chart;

        if (
          !chart ||
          typeof chart !== "object" ||
          Array.isArray(chart)
        ) {
          return privateJson({
            error: "Tabla inválida."
          }, 400);
        }

        // Validar las 400 relaciones.
        for (const attackType of TYPES) {
          const row = chart[attackType];

          if (
            !row ||
            typeof row !== "object" ||
            Array.isArray(row)
          ) {
            return privateJson({
              error: "Falta una fila de la tabla."
            }, 400);
          }

          for (const defenseType of TYPES) {
            if (
              !TYPE_VALUES.includes(row[defenseType])
            ) {
              return privateJson({
                error: "Hay una relación de tipos inválida."
              }, 400);
            }
          }
        }

        const draft = {
          chart,
          updatedAt: new Date().toISOString()
        };

        await env.EDITOR_DRAFTS.put(
          "type-chart-draft",
          JSON.stringify(draft)
        );

        return privateJson({
          ok: true,
          message: "Tabla de tipos guardada.",
          updatedAt: draft.updatedAt
        });
      }
      if (
        url.pathname === "/editor-api/draft" &&
        request.method === "GET"
      ) {
        const draft = await env.EDITOR_DRAFTS.get(
          "main-draft",
          "json"
        );

        return privateJson({
          ok: true,
          draft: draft || {
            notes: "",
            updatedAt: null
          }
        });
      }

      // Guardar borrador.
      if (
        url.pathname === "/editor-api/draft" &&
        request.method === "PUT"
      ) {
        const contentLength = Number(
          request.headers.get("Content-Length") || 0
        );

        if (contentLength > 100000) {
          return privateJson({
            error: "El borrador es demasiado grande."
          }, 413);
        }

        let body;

        try {
          const raw = await request.text();

          if (raw.length > 100000) {
            return privateJson({
              error: "El borrador es demasiado grande."
            }, 413);
          }

          body = JSON.parse(raw);
        } catch {
          return privateJson({
            error: "JSON inválido."
          }, 400);
        }

        if (
          !body ||
          typeof body !== "object" ||
          Array.isArray(body) ||
          typeof body.notes !== "string" ||
          body.notes.length > 50000
        ) {
          return privateJson({
            error: "Formato de borrador inválido."
          }, 400);
        }

        const draft = {
          notes: body.notes,
          updatedAt: new Date().toISOString()
        };

        await env.EDITOR_DRAFTS.put(
          "main-draft",
          JSON.stringify(draft)
        );

        return privateJson({
          ok: true,
          message: "Borrador guardado.",
          updatedAt: draft.updatedAt
        });
      }

      // Regression suite lives in one private KV value; no list() per test.
      if(url.pathname==='/editor-api/regression'){
        if(!['GET','POST'].includes(request.method))return privateJson({error:'Método no permitido.'},405);
        if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
        try{
          const key='alpha04:regression-tests:v1',tests=await env.EDITOR_DRAFTS.get(key,'json')||[];
          if(request.method==='GET')return privateJson({ok:true,tests});
          const raw=await request.text();if(raw.length>25000)return privateJson({error:'Solicitud demasiado grande.'},413);
          const body=JSON.parse(raw);
          if(body.action==='save'){
            const test=normalizeRegressionCase(body.test),index=tests.findIndex(t=>t.name===test.name);
            if(index<0&&tests.length>=30)return privateJson({error:'Máximo de 30 pruebas guardadas.'},400);
            if(index>=0)tests[index]=test;else tests.push(test);
            await env.EDITOR_DRAFTS.put(key,JSON.stringify(tests));return privateJson({ok:true,count:tests.length});
          }
          if(body.action==='delete'){
            if(typeof body.name!=='string')return privateJson({error:'Nombre inválido.'},400);
            const remaining=tests.filter(t=>t.name!==body.name);
            await env.EDITOR_DRAFTS.put(key,JSON.stringify(remaining));return privateJson({ok:true,count:remaining.length});
          }
          if(body.action==='run'){
            const selected=body.name?tests.filter(t=>t.name===body.name):tests.slice(0,10);
            if(!selected.length)return privateJson({error:'No se encontraron pruebas guardadas.'},404);
            const {catalog,chart}=await candidateFromDrafts(env),results=[];
            for(const test of selected){try{results.push(runRegressionCase(test,catalog,chart));}
              catch(e){results.push({name:test.name,passed:false,error:String(e.message||e)});}}
            return privateJson({ok:true,passed:results.every(r=>r.passed),results});
          }
          if(body.action==='compare'){
            if(!env.PUBLIC_CONTENT)return privateJson({error:'PUBLIC_CONTENT no está conectado.'},503);
            const latest=await env.PUBLIC_CONTENT.get('public-v1:current','json');
            const published=body.revision?await env.PUBLIC_CONTENT.get(`public-v1:snapshot:${body.revision}`,'json'):latest;
            if(!published?.catalog||!published?.chart)return privateJson({error:'La versión pública seleccionada no existe.'},404);
            const {catalog,chart}=await candidateFromDrafts(env),results=[];
            for(const test of tests.slice(0,10)){
              try{
                const draft=runRegressionCase(test,catalog,chart),baseline=runRegressionCase(test,published.catalog,published.chart);
                results.push({name:test.name,draftPass:draft.passed,publishedPass:baseline.passed,equal:JSON.stringify(draft.actual)===JSON.stringify(baseline.actual),draft:draft.actual,published:baseline.actual});
              }catch(e){results.push({name:test.name,equal:false,error:String(e.message||e)});}
            }
            return privateJson({ok:true,revision:published.revision,total:tests.length,compared:results.length,results});
          }
          if(body.action==='capture'){
            const test=normalizeRegressionCase(body.test),{catalog,chart}=await candidateFromDrafts(env);
            return privateJson({ok:true,result:runRegressionCase(test,catalog,chart)});
          }
          return privateJson({error:'Acción desconocida.'},400);
        }catch(e){return privateJson({error:String(e.message||e)},400);}
      }
      // Vista previa, historial y publicación: ninguna ruta de consulta publica contenido.
      if(url.pathname==='/editor-api/release-preview'&&['GET','POST'].includes(request.method)){
        if(!env.PUBLIC_CONTENT)return privateJson({error:'Falta conectar PUBLIC_CONTENT.'},503);
        try{
          if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
          const draft=await candidateFromDrafts(env),current=await env.PUBLIC_CONTENT.get('public-v1:current','json');
          const selection=request.method==='POST'?(await request.json()).selection:undefined;
          const chosen=selectRelease(current?.catalog,draft.catalog,selection),validation=validateRelease(chosen.catalog,draft.chart);
          const regression=validation.ok?await releaseRegression(env,chosen.catalog,draft.chart):{passed:false,count:0,results:[]};
          return privateJson({ok:true,validation,regression,diff:publicationDiff(current,{catalog:draft.catalog}),autoIncluded:chosen.autoIncluded,currentRevision:current?.revision||null});
        }catch(e){return privateJson({error:String(e.message||e)},500);}
      }
      if(url.pathname==='/editor-api/release-history'&&request.method==='GET'){
        if(!env.PUBLIC_CONTENT)return privateJson({error:'Falta conectar PUBLIC_CONTENT.'},503);
        const [current,history]=await Promise.all([env.PUBLIC_CONTENT.get('public-v1:current','json'),env.PUBLIC_CONTENT.get('public-v1:history','json')]);
        return privateJson({ok:true,currentRevision:current?.revision||null,history:history||[]});
      }
      if(url.pathname==='/editor-api/release-rollback'&&request.method==='POST'){
        if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
        if(!env.PUBLIC_CONTENT)return privateJson({error:'Falta conectar PUBLIC_CONTENT.'},503);
        try{const body=await request.json();
          if(body.confirm!==true||typeof body.revision!=='string'||!/^patch-[a-z0-9-]{1,70}$/.test(body.revision))return privateJson({error:'Confirmación o revisión inválida.'},400);
          const history=await env.PUBLIC_CONTENT.get('public-v1:history','json')||[];
          if(!history.some(item=>item.revision===body.revision))return privateJson({error:'Versión no incluida en historial.'},404);
          const restored=await env.PUBLIC_CONTENT.get(`public-v1:snapshot:${body.revision}`,'json');
          if(!restored)return privateJson({error:'Snapshot de esa versión no disponible; no se modificó el público.'},409);
          // Solo el puntero mutable cambia. Los combates en curso conservan su revisión.
          await env.PUBLIC_CONTENT.put('public-v1:current',JSON.stringify(restored));
          return privateJson({ok:true,revision:restored.revision,message:'Reversión manual aplicada.'});
        }catch(e){return privateJson({error:String(e.message||e)},500);}
      }
      if((url.pathname==='/editor-api/publish-alpha'||url.pathname==='/editor-api/publish-patch')&&request.method==='POST'){
        if(request.headers.get('Origin')!==url.origin)return privateJson({error:'Origen no autorizado.'},403);
        if(!env.PUBLIC_CONTENT||!env.EDITOR_SPRITES)return privateJson({error:'Falta conectar PUBLIC_CONTENT o EDITOR_SPRITES.'},503);
        try{
          const body=await request.json().catch(()=>({}));
          if(body.confirm!==true)return privateJson({error:'Se requiere confirmación manual explícita.'},400);
          const draft=await candidateFromDrafts(env);
          const current=await env.PUBLIC_CONTENT.get('public-v1:current','json');
          const chosen=selectRelease(current?.catalog,draft.catalog,body.selection),catalog=chosen.catalog,chart=draft.chart,validation=validateRelease(catalog,chart);
          if(!validation.ok)return privateJson({error:'Parche con errores técnicos; no publicado.',validation},422);
          const regression=await releaseRegression(env,catalog,chart);
          if((!regression.passed||validation.warnings.length)&&body.confirmWarnings!==true)return privateJson({error:'Revisá las advertencias y pruebas fallidas antes de autorizar la publicación.',validation,regression},409);
          if(body.expectedRevision!==(current?.revision||null))return privateJson({error:'El contenido publicado cambió; revisá otra vez la vista previa.'},409);
          const publishedAt=new Date().toISOString(),revision=`patch-${Date.now().toString(36)}-${crypto.randomUUID().slice(0,8)}`;
          const playlists={};for(const mode of ['lobby','battle'])playlists[mode]=await env.EDITOR_DRAFTS.get('alpha05:music-playlist:'+mode,'json')??current?.musicPlaylists?.[mode]??[];
          const resources=await releaseResources(env,catalog,revision,current||{},TYPES,playlists);
          const uiLayout=await env.EDITOR_DRAFTS.get('alpha04:ui-layout:v1','json')||current?.uiLayout||{};
          const candidate={ok:true,version:'1.0.0-alpha',revision,publishedAt,types:TYPES,chart,catalog,uiLayout,musicPlaylists:playlists,assets:resources.assets};
          // Recursos preparados antes del cambio del puntero público.
          await env.PUBLIC_CONTENT.put(`public-v1:snapshot:${revision}`,JSON.stringify(candidate));
          const history=await env.PUBLIC_CONTENT.get('public-v1:history','json');
          const previousEntry=current?.revision?{revision:current.revision,publishedAt:current.publishedAt||'versión anterior',counts:{}}:null;
          await env.PUBLIC_CONTENT.put('public-v1:history',JSON.stringify(nextHistory(previousEntry?nextHistory(history,previousEntry):history,{revision,publishedAt,counts:validation.counts})));
          await env.PUBLIC_CONTENT.put('public-v1:current',JSON.stringify(candidate));
          return privateJson({ok:true,revision,publishedAt,resources:{copied:resources.copied,reused:resources.reused},validation,regression,message:'Parche publicado manualmente.'});
        }catch(e){return privateJson({error:'Parche no publicado: '+String(e.message||e)},500);}
      }

      return privateJson({
        error: "Ruta privada no encontrada."
      }, 404);
    }

    // Rutas públicas existentes.
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: cors });
    }

    if (url.pathname === "/health") {
      return json({
        ok: true,
        service: "Duelo Pixel Rooms",
        version: 1
      });
    }

    // Crear una sala.
    if (
      url.pathname === "/api/rooms" &&
      request.method === "POST"
    ) {
      let body = {};

      try {
        body = await request.json();
      } catch {}

      const code = makeCode();
      const id = env.ROOMS.idFromName(code);
      const stub = env.ROOMS.get(id);

      const init = await stub.fetch(
        "https://room.internal/init",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            code,
            createdAt: Date.now(),
            hostName: cleanName(body.name)
          })
        }
      );

      if (!init.ok) {
        return json({
          error: "No se pudo crear la sala."
        }, 500);
      }

      return json({ code });
    }

    // Conectar jugadores a una sala.
    const match = url.pathname.match(
      /^\/api\/rooms\/([A-Z0-9]{6})$/i
    );

    if (match) {
      const code = match[1].toUpperCase();
      const id = env.ROOMS.idFromName(code);
      const stub = env.ROOMS.get(id);

      const target = new URL(request.url);

      target.pathname = "/connect";
      target.searchParams.set("code", code);
      target.searchParams.set(
        "name",
        cleanName(url.searchParams.get("name"))
      );

      return stub.fetch(
        new Request(target, request)
      );
    }

    if (env.ASSETS) {
      return env.ASSETS.fetch(request);
    }

    return json({
      error: "Ruta no encontrada."
    }, 404);
  }
};

// Generar código de sala.
function makeCode() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = new Uint8Array(6);

  crypto.getRandomValues(bytes);

  return [...bytes]
    .map(x => chars[x % chars.length])
    .join("");
}

function cleanName(value) {
  const name = String(value || "Jugador")
    .trim()
    .replace(/[<>\u0000-\u001f]/g, "")
    .slice(0, 20);

  return name || "Jugador";
}

// Sistema de salas online.
export class Room {
  constructor(state) {
    this.state = state;
    this.storage = state.storage;
  }

  async fetch(request) {
    const url = new URL(request.url);

    if (
      url.pathname === "/init" &&
      request.method === "POST"
    ) {
      const body = await request.json();
      const current = await this.storage.get("room");

      if (!current) {
        await this.storage.put("room", {
          code: body.code,
          createdAt: body.createdAt,
          players: []
        });

        await this.state.storage.setAlarm(
          Date.now() + 6 * 60 * 60 * 1000
        );
      }

      return new Response("ok");
    }

    if (url.pathname !== "/connect") {
      return new Response("Not found", {
        status: 404
      });
    }

    if (
      request.headers.get("Upgrade") !== "websocket"
    ) {
      return new Response(
        "Se requiere WebSocket",
        { status: 426 }
      );
    }

    const room = await this.storage.get("room");

    if (!room) {
      return new Response(
        JSON.stringify({
          error: "La sala no existe o expiró."
        }),
        {
          status: 404,
          headers: {
            "Content-Type": "application/json"
          }
        }
      );
    }

    const sockets = this.state.getWebSockets();

    if (sockets.length >= 2) {
      return new Response(
        JSON.stringify({
          error: "La sala ya tiene dos jugadores."
        }),
        {
          status: 409,
          headers: {
            "Content-Type": "application/json"
          }
        }
      );
    }

    const used = sockets.map(s => {
      try {
        return s.deserializeAttachment()?.role;
      } catch {
        return null;
      }
    });

    const role = used.includes("host")
      ? "guest"
      : "host";

    const pair = new WebSocketPair();

    const client = pair[0];
    const server = pair[1];

    this.state.acceptWebSocket(server);

    server.serializeAttachment({
      role,
      name: cleanName(url.searchParams.get("name"))
    });

    const updated = await this.getRoom();

    updated.players = (
      updated.players || []
    ).filter(p => p.role !== role);

    updated.players.push({
      role,
      name: cleanName(url.searchParams.get("name")),
      ready: false,
      team: []
    });

    await this.storage.put("room", updated);

    this.send(server, {
      type: "welcome",
      role,
      code: updated.code
    });

    this.broadcast({
      type: "room",
      room: this.publicRoom(updated)
    });

    return new Response(null, {
      status: 101,
      webSocket: client
    });
  }

  async webSocketMessage(socket, message) {
    let data;

    try {
      data = JSON.parse(
        typeof message === "string"
          ? message
          : new TextDecoder().decode(message)
      );
    } catch {
      return;
    }

    const attachment =
      socket.deserializeAttachment() || {};

    const role = attachment.role;

    if (!role) return;

    const room = await this.getRoom();

    const player = (
      room.players || []
    ).find(p => p.role === role);

    if (!player) return;

    if (data.type === "ready") {
      player.ready = !!data.ready;

    } else if (data.type === "team") {
      if (
        !Array.isArray(data.team) ||
        data.team.length !== 8 ||
        data.team.some(
          x => typeof x !== "string" ||
          x.length > 100
        )
      ) {
        this.send(socket, {
          type: "error",
          message:
            "El equipo debe contener exactamente 8 identificadores de criatura."
        });
        return;
      }

      player.team = [...new Set(data.team)];

      if (player.team.length !== 8) {
        this.send(socket, {
          type: "error",
          message:
            "El equipo no puede tener criaturas duplicadas."
        });
        return;
      }

    } else if (data.type === "chat") {
      const text = String(data.text || "")
        .trim()
        .slice(0, 240);

      if (text) {
        this.broadcast({
          type: "chat",
          role,
          name: player.name,
          text,
          at: Date.now()
        });
      }

      return;

    } else if (data.type === "ping") {
      this.send(socket, {
        type: "pong",
        at: Date.now()
      });
      return;

    } else {
      this.send(socket, {
        type: "error",
        message:
          "Mensaje no reconocido por el servidor."
      });
      return;
    }

    await this.storage.put("room", room);

    this.broadcast({
      type: "room",
      room: this.publicRoom(room)
    });

    if (
      room.players.length === 2 &&
      room.players.every(
        p => p.ready && p.team.length === 8
      )
    ) {
      this.broadcast({
        type: "ready_to_battle",
        message:
          "Ambos jugadores están listos. La sala está preparada para iniciar el combate online."
      });
    }
  }

  async alarm() {
    for (
      const socket of this.state.getWebSockets()
    ) {
      try {
        socket.close(1000, "Sala expirada");
      } catch {}
    }

    await this.storage.delete("room");
  }

  async webSocketClose(socket) {
    await this.removeSocket(socket);
  }

  async webSocketError(socket) {
    await this.removeSocket(socket);
  }

  async removeSocket(socket) {
    let attachment = {};

    try {
      attachment =
        socket.deserializeAttachment() || {};
    } catch {}

    const room = await this.getRoom();

    room.players = (
      room.players || []
    ).filter(
      p => p.role !== attachment.role
    );

    await this.storage.put("room", room);

    this.broadcast({
      type: "room",
      room: this.publicRoom(room)
    });

    this.broadcast({
      type: "notice",
      message:
        "Un jugador se desconectó. La sala seguirá abierta para volver a entrar."
    });
  }

  async getRoom() {
    return (
      await this.storage.get("room")
    ) || {
      code: "",
      players: []
    };
  }

  publicRoom(room) {
    return {
      code: room.code,
      players: (
        room.players || []
      ).map(p => ({
        role: p.role,
        name: p.name,
        ready: !!p.ready,
        teamCount: (
          p.team || []
        ).length
      })),
      capacity: 2
    };
  }

  send(socket, data) {
    try {
      socket.send(JSON.stringify(data));
    } catch {}
  }

  broadcast(data) {
    for (
      const socket of this.state.getWebSockets()
    ) {
      this.send(socket, data);
    }
  }
}

