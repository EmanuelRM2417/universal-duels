// Fondos del menú: biblioteca privada en R2 y lista pública en KV.
// La publicación es independiente de los parches del catálogo y nunca cambia
// un recurso visible hasta que el usuario pulsa «Aplicar al menú».
export const MENU_DRAFT_KEY='alpha10:menu-scenes:draft:v1';
export const MENU_PUBLIC_KEY='public-v1:menu-scenes';
const PNG_HEADER=[137,80,78,71,13,10,26,10];
const SCENE_ID=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_SCENES=50;
const MAX_BYTES=20*1024*1024;
const json=(value,status=200)=>new Response(JSON.stringify(value),{status,headers:{'Content-Type':'application/json','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const fail=(message,status)=>json({ok:false,error:message},status);
export function sceneIdFromName(name){return String(name||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,65).replace(/-$/g,'');}
export function inspectScenePng(bytes){
 if(!(bytes instanceof Uint8Array)||bytes.length<33||bytes.length>MAX_BYTES)throw Error('PNG inválido o superior a 20 MB.');
 if(!PNG_HEADER.every((x,i)=>bytes[i]===x)||String.fromCharCode(...bytes.slice(12,16))!=='IHDR')throw Error('El archivo debe ser PNG.');
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),width=view.getUint32(16),height=view.getUint32(20);
 if(width<640||height<360||width>4096||height>3072||width/height<1.30||width/height>2.40)throw Error('Se requiere una imagen horizontal entre 640×360 y 4096×3072 (se recomienda 16:9).');
 return {width,height};
}
export function normalizeMenuScenes(raw){
 const list=Array.isArray(raw)?raw:Array.isArray(raw?.scenes)?raw.scenes:[];
 return list.filter(x=>x&&SCENE_ID.test(x.id||'')&&x.id.length<=65&&typeof x.name==='string'&&typeof x.key==='string'&&x.key.startsWith('menu-scenes/images/')&&x.key.endsWith('.png')).slice(0,MAX_SCENES).map(x=>({id:x.id,name:x.name.slice(0,70),key:x.key,enabled:x.enabled===true}));
}
export async function menuScenesEditorApi(request,env,url){
 const prefix='/editor-api/menu-scenes';
 if(url.pathname!==prefix&&!url.pathname.startsWith(prefix+'/'))return null;
 if(!env.EDITOR_SPRITES||!env.PUBLIC_CONTENT||!env.EDITOR_DRAFTS)return fail('Almacenamiento de fondos no conectado.',503);
 const readLive=async()=>await env.PUBLIC_CONTENT.get(MENU_PUBLIC_KEY,'json')||{revision:null,scenes:[]};
 const readDraft=async()=>{const d=await env.EDITOR_DRAFTS.get(MENU_DRAFT_KEY,'json');return normalizeMenuScenes(d===null?await readLive():d);};
 const writeDraft=async scenes=>env.EDITOR_DRAFTS.put(MENU_DRAFT_KEY,JSON.stringify({scenes}));
 const needsOrigin=request.method!=='GET';
 if(needsOrigin&&request.headers.get('Origin')!==url.origin)return fail('Origen no autorizado.',403);
 if(url.pathname===prefix){
  if(request.method==='GET'){
   const [scenes,live]=await Promise.all([readDraft(),readLive()]);
   return json({ok:true,scenes:scenes.map(({id,name,enabled})=>({id,name,enabled})),liveRevision:live.revision||null,liveCount:normalizeMenuScenes(live).filter(x=>x.enabled).length});
  }
  if(request.method==='POST'){
   const name=(url.searchParams.get('name')||'').trim().replace(/[<>\u0000-\u001f]/g,'').slice(0,70),id=sceneIdFromName(name);
   if(!name||!id)return fail('Indicá un nombre válido.',400);
   if(!(request.headers.get('Content-Type')||'').toLowerCase().startsWith('image/png'))return fail('Solo PNG.',415);
   const advertised=Number(request.headers.get('Content-Length')||0);
   if(advertised>MAX_BYTES)return fail('PNG superior a 20 MB.',413);
   const bytes=new Uint8Array(await request.arrayBuffer());let dimensions;
   try{dimensions=inspectScenePng(bytes);}catch(e){return fail(e.message,400);}
   const scenes=await readDraft(),existing=scenes.find(x=>x.id===id);
   if(!existing&&scenes.length>=MAX_SCENES)return fail('Máximo 50 fondos.',409);
   const key=`menu-scenes/images/${id}-${crypto.randomUUID()}.png`;
   await env.EDITOR_SPRITES.put(key,bytes,{httpMetadata:{contentType:'image/png'}});
   const entry={id,name,key,enabled:existing?.enabled===true};
   if(existing)scenes.splice(scenes.indexOf(existing),1,entry);else scenes.push(entry);
   await writeDraft(scenes);
   return json({ok:true,id,name,...dimensions,enabled:entry.enabled});
  }
  return fail('Método no permitido.',405);
 }
 if(url.pathname===prefix+'/apply'){
  if(request.method!=='POST')return fail('Método no permitido.',405);
  const body=await request.json().catch(()=>({}));if(body.confirm!==true)return fail('Confirmación requerida.',400);
  const live=await readLive();if((body.expectedRevision??null)!==(live.revision??null))return fail('Los fondos públicos cambiaron. Actualizá la galería.',409);
  const scenes=await readDraft();
  for(const scene of scenes){if(!await env.EDITOR_SPRITES.head(scene.key))return fail('Falta la imagen de '+scene.name+'.',409);}
  const revision=crypto.randomUUID();
  await env.PUBLIC_CONTENT.put(MENU_PUBLIC_KEY,JSON.stringify({revision,scenes}));
  return json({ok:true,revision,active:scenes.filter(x=>x.enabled).length});
 }
 const match=url.pathname.match(/^\/editor-api\/menu-scenes\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/(image))?$/);
 if(!match||match[1].length>65)return fail('Fondo desconocido.',404);
 const [,id,resource]=match,scenes=await readDraft(),entry=scenes.find(x=>x.id===id);
 if(!entry)return fail('Fondo inexistente.',404);
 if(resource==='image'&&request.method==='GET'){
  const asset=await env.EDITOR_SPRITES.get(entry.key);
  return asset?new Response(asset.body,{headers:{'Content-Type':'image/png','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}}):fail('PNG no encontrado.',404);
 }
 if(resource)return fail('Método no permitido.',405);
 if(request.method==='PATCH'){
  const body=await request.json().catch(()=>({}));
  if(typeof body.enabled!=='boolean')return fail('Estado inválido.',400);
  entry.enabled=body.enabled;await writeDraft(scenes);
  return json({ok:true,id,enabled:entry.enabled});
 }
 if(request.method==='DELETE'){
  await writeDraft(scenes.filter(x=>x.id!==id));
  // No borrar bytes: pueden seguir referenciados por una versión pública vigente.
  return json({ok:true,id});
 }
 return fail('Método no permitido.',405);
}
