// Private drafts and explicitly published Beta menu/portal assets.
export const BETA_ASSET_IDS=Object.freeze(['casual','practice','private','quick','normal','singles','doubles','portal','mass']);
export const BETA_ASSET_KEY='public-v1:beta-assets';
const prefix='/editor-api/beta-assets',draftKey=id=>'beta01:assets:draft:'+id,MAX=8*1024*1024;
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
const fail=(error,status)=>json({ok:false,error},status);
const safe=(entry,id)=>entry&&typeof entry.key==='string'&&new RegExp('^beta-assets/'+id+'-[0-9a-f-]{36}\\.(png|gif)$').test(entry.key)&&['image/png','image/gif'].includes(entry.mime)&&entry.key.endsWith(entry.mime==='image/gif'?'.gif':'.png')&&(id!=='portal'||entry.mime==='image/gif');
export function inspectBetaAsset(bytes,id,mime){
 if(!BETA_ASSET_IDS.includes(id)||!(bytes instanceof Uint8Array)||bytes.length>MAX)throw Error('Recurso inválido o mayor a 8 MB.');
 let width,height;
 if(mime==='image/gif'){
  if(bytes.length<14||!['GIF87a','GIF89a'].includes(String.fromCharCode(...bytes.slice(0,6))))throw Error('GIF inválido.');
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);width=v.getUint16(6,true);height=v.getUint16(8,true);
 }else if(mime==='image/png'&&id!=='portal'){
  if(bytes.length<33||![137,80,78,71,13,10,26,10].every((n,i)=>bytes[i]===n)||String.fromCharCode(...bytes.slice(12,16))!=='IHDR')throw Error('PNG inválido.');
  const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);width=v.getUint32(16);height=v.getUint32(20);
 }else throw Error(id==='portal'?'El portal requiere un GIF.':'Solo PNG o GIF.');
 if(width<1||height<1||width>2048||height>2048)throw Error('Dimensiones máximas: 2048 × 2048.');
 return {width,height};
}
async function bytesLimited(req){
 if(Number(req.headers.get('Content-Length')||0)>MAX)throw Error('Recurso mayor a 8 MB.');
 if(!req.body)throw Error('Falta la imagen.');const reader=req.body.getReader(),parts=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>MAX){await reader.cancel().catch(()=>{});throw Error('Recurso mayor a 8 MB.');}parts.push(value);}}finally{reader.releaseLock();}
 const out=new Uint8Array(size);let offset=0;for(const part of parts){out.set(part,offset);offset+=part.byteLength;}return out;
}
export async function betaAssetsEditorApi(req,env,url){
 if(url.pathname!==prefix&&!url.pathname.startsWith(prefix+'/'))return null;
 if(!env.EDITOR_DRAFTS||!env.PUBLIC_CONTENT||!env.EDITOR_SPRITES)return fail('Almacenamiento no conectado.',503);
 if(req.method!=='GET'&&req.headers.get('Origin')!==url.origin)return fail('Origen no autorizado.',403);
 const live=await env.PUBLIC_CONTENT.get(BETA_ASSET_KEY,'json')||{revision:null,assets:{}};
 const draft=async id=>{const d=await env.EDITOR_DRAFTS.get(draftKey(id),'json');const entry=d===null?live.assets?.[id]:d;if(!safe(entry,id))return null;return entry;};
 if(url.pathname===prefix&&req.method==='GET'){
  const assets={};for(const id of BETA_ASSET_IDS){const d=await draft(id);if(d)assets[id]={mime:d.mime,width:d.width,height:d.height};}return json({ok:true,assets,revision:live.revision||null});
 }
 if(url.pathname===prefix+'/apply'&&req.method==='POST'){
  const body=await req.json().catch(()=>({}));if(body.confirm!==true)return fail('Confirmación requerida.',400);
  if((body.expectedRevision??null)!==(live.revision??null))return fail('Los recursos públicos cambiaron. Actualizá la pestaña.',409);
  const assets={};for(const id of BETA_ASSET_IDS){const d=await draft(id);if(!d)continue;if(!await env.EDITOR_SPRITES.head(d.key))return fail('Falta el recurso '+id,409);assets[id]=d;}
  const revision=crypto.randomUUID();await env.PUBLIC_CONTENT.put(BETA_ASSET_KEY,JSON.stringify({revision,assets}));return json({ok:true,revision});
 }
 const id=url.pathname.slice(prefix.length+1);if(!BETA_ASSET_IDS.includes(id))return fail('Recurso desconocido.',404);
 if(req.method==='GET'){
  const d=await draft(id);if(!d)return fail('Sin imagen.',404);const object=await env.EDITOR_SPRITES.get(d.key);return object?new Response(object.body,{headers:{'Content-Type':d.mime,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}}):fail('Imagen no encontrada.',404);
 }
 if(req.method==='PUT'){
  try{const mime=(req.headers.get('Content-Type')||'').split(';')[0].toLowerCase(),bytes=await bytesLimited(req),dimensions=inspectBetaAsset(bytes,id,mime),key=`beta-assets/${id}-${crypto.randomUUID()}.${mime==='image/gif'?'gif':'png'}`;
   await env.EDITOR_SPRITES.put(key,bytes,{httpMetadata:{contentType:mime}});await env.EDITOR_DRAFTS.put(draftKey(id),JSON.stringify({key,mime,...dimensions}));return json({ok:true,...dimensions});
  }catch(e){return fail(e.message,400);}
 }
 if(req.method==='DELETE'){await env.EDITOR_DRAFTS.put(draftKey(id),JSON.stringify({deleted:true}));return json({ok:true});}
 return fail('Método no permitido.',405);
}
