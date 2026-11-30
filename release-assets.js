import { slowGif } from './idle-gif.js';
// Pure R2 release resource handler: no Cloudflare-specific imports.
// Build a versioned, immutable asset manifest. Unchanged bytes keep their old R2
// object path, so small content patches don't re-upload the whole art collection.
export async function releaseResources(env,catalog,revision,previous={},types=[],playlists={}){
  if(!env.EDITOR_SPRITES)throw Error('Almacenamiento de sprites sin conectar.');
  const r2=env.EDITOR_SPRITES,assets={sprites:{},idleGifs:{},itemSprites:{},environment:{},typeIcons:{},audio:{},tutorialImages:{}},pending=[],pendingGifs=[];
  const choose=async(src,dest,oldPath,required)=>{
    const draft=await r2.head(src),old=oldPath?await r2.head(oldPath):null;
    if(draft&&old&&draft.etag&&old.etag&&draft.etag===old.etag)return oldPath;
    if(draft){pending.push([src,dest]);return dest;}
    if(old)return oldPath;
    if(required)throw Error('Falta el sprite o recurso visual requerido: '+src);
    return null;
  };
  for(const id of new Set(Object.values(catalog.entities||{}).map(e=>e?.definition?.spriteId).filter(Boolean))){
    const oldPath=previous.assets?.sprites?.[id]||(previous.revision?`published/${previous.revision}/sprites/${id}.png`:null);
    assets.sprites[id]=await choose(`drafts/${id}.png`,`published/${revision}/sprites/${id}.png`,oldPath,true);
  }
  for(const entityId of Object.keys(catalog.entities||{}))for(const view of ['front','back']){
    const id=`${entityId}/${view}`;
    // Explicit deletion prevents a prior publication from silently reviving the GIF.
    if(await r2.head(`idle-gifs/disabled/${entityId}/${view}`))continue;
    const oldPath=previous.assets?.idleGifs?.[id]||null;
    const speed=Number(catalog.entities[entityId]?.definition?.idleGifSpeed??0.5);
    const source=`idle-gifs/${id}.gif`,dest=`published/${revision}/idle-gifs/${id}.gif`;
    if(Math.abs(speed-0.5)<0.00001){
      // Legacy GIF files are stored at ×0.5 and remain byte-identical.
      const path=await choose(source,dest,oldPath,false);
      if(path)assets.idleGifs[id]=path;
    }else{
      const draft=await r2.head(source),old=oldPath?await r2.head(oldPath):null;
      if(draft){
        if(old?.customMetadata?.udGifSource===draft.etag&&Number(old?.customMetadata?.udGifSpeed)===speed)assets.idleGifs[id]=oldPath;
        else{assets.idleGifs[id]=dest;pendingGifs.push({src:source,dst:dest,factor:0.5/speed,etag:draft.etag,speed});}
      }else if(old){
        const previousSpeed=Number(previous.catalog?.entities?.[entityId]?.definition?.idleGifSpeed??0.5);
        assets.idleGifs[id]=dest;
        pendingGifs.push({src:oldPath,dst:dest,factor:previousSpeed/speed,etag:'legacy',speed});
      }
    }
  }
  for(const id of new Set(Object.values(catalog.items||{}).map(e=>e?.definition?.spriteId).filter(Boolean))){
    const oldPath=previous.assets?.itemSprites?.[id]||null;
    assets.itemSprites[id]=await choose(`item-sprites/${id}.png`,`published/${revision}/item-sprites/${id}.png`,oldPath,true);
  }
  for(const category of ['weathers','scenarios'])for(const entry of Object.values(catalog[category]||{})){
    const id=entry?.definition?.imageId;if(!id)continue;
    const key=`${category}/${id}`,oldPath=previous.assets?.environment?.[key]||(previous.revision?`published/${previous.revision}/environment/${key}.png`:null);
    assets.environment[key]=await choose(`environment/${key}.png`,`published/${revision}/environment/${key}.png`,oldPath,true);
  }
  // Optional neutral stage sprite, outside the combat-scenario catalog.
  // Fallback remains the original grey when no neutral PNG has ever been published.
  const neutralKey='scenarios/ud-neutral-default',neutralOldPath=previous.assets?.environment?.[neutralKey]||null;
  const neutralPath=await choose('environment/'+neutralKey+'.png','published/'+revision+'/environment/'+neutralKey+'.png',neutralOldPath,false);
  if(neutralPath)assets.environment[neutralKey]=neutralPath;
  for(const entry of Object.values(catalog.tutorial||{})){
    const id=entry?.definition?.imageId;if(!id)continue;
    const oldPath=previous.assets?.tutorialImages?.[id]||null;
    assets.tutorialImages[id]=await choose(`tutorial/${id}.png`,`published/${revision}/tutorial/${id}.png`,oldPath,true);
  }
  // Audio publicado por revisión. Los borradores nunca se sirven al juego público.
  for(const [category,entries] of [['scenarios',Object.values(catalog.scenarios||{})]])for(const entry of entries){
    const id=entry?.definition?.soundId;if(!id)continue;
    const key=`${category}/${id}`,oldPath=previous.assets?.audio?.[key]||null;
    assets.audio[key]=await choose(`audio/${key}.mp3`,`published/${revision}/audio/${key}.mp3`,oldPath,true);
  }
  for(const id of ['lobby','battle','stat-up','stat-down','physical','special','status','portal-in','portal-out']){
    const oldPath=previous.assets?.audio?.[id]||null;
    const path=await choose(`audio/global/${id}.mp3`,`published/${revision}/audio/global/${id}.mp3`,oldPath,false);
    if(path)assets.audio[id]=path;
  }
  for(const mode of ['lobby','battle'])for(const track of playlists[mode]||[]){
    const key=`playlists/${mode}/${track.id}`,oldPath=previous.assets?.audio?.[key]||null;
    assets.audio[key]=await choose(`audio/${key}.mp3`,`published/${revision}/audio/${key}.mp3`,oldPath,true);
  }
  for(const id of types){
    const oldPath=previous.assets?.typeIcons?.[id]||(previous.revision?`published/${previous.revision}/type-icons/${id}.png`:null);
    const path=await choose(`type-icons/${id}.png`,`published/${revision}/type-icons/${id}.png`,oldPath,false);
    if(path)assets.typeIcons[id]=path;
  }
  // Preflight completes before any object is written. A failed copy never moves
  // the public current-version pointer.
  for(const [src,dst] of pending){
    const obj=await r2.get(src);
    if(!obj)throw Error('El recurso desapareció antes de publicar: '+src);
    await r2.put(dst,obj.body,{httpMetadata:obj.httpMetadata,customMetadata:obj.customMetadata});
  }
  for(const gif of pendingGifs){
    const obj=await r2.get(gif.src);if(!obj)throw Error('GIF desapareció antes de publicar: '+gif.src);
    const processed=slowGif(await obj.arrayBuffer(),gif.factor);
    await r2.put(gif.dst,processed.bytes,{httpMetadata:{contentType:'image/gif'},customMetadata:{udGifSource:gif.etag,udGifSpeed:String(gif.speed)}});
  }
  return {assets,copied:pending.length+pendingGifs.length,reused:Object.keys(assets.sprites).length+Object.keys(assets.idleGifs).length+Object.keys(assets.itemSprites).length+Object.keys(assets.environment).length+Object.keys(assets.typeIcons).length+Object.keys(assets.tutorialImages).length+Object.keys(assets.audio).length-pending.length-pendingGifs.length};
}
