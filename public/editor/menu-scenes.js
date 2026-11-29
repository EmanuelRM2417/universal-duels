/* Fondos del menú: gestión de galería desde el Editor privado. */
(()=>{'use strict';
 const root=document.getElementById('udMenuScenes');if(!root)return;
 const byId=id=>document.getElementById(id),grid=byId('udScenesGrid'),status=byId('udScenesStatus');
 const name=byId('udSceneName'),file=byId('udSceneFile'),apply=byId('udScenesApply'),upload=byId('udScenesUpload');
 const dialog=byId('udSceneFullView'),dialogImage=byId('udSceneFullImage'),dialogTitle=byId('udSceneFullTitle');
 let liveRevision=null,loading=false;
 const api='/editor-api/menu-scenes';
 const setStatus=message=>{status.textContent=message;};
 async function jsonRequest(url,options){const r=await fetch(url,{cache:'no-store',...options}),j=await r.json();if(!r.ok||!j.ok)throw Error(j.error||'No se pudo completar la operación.');return j;}
 function make(tag,cls,text){const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node;}
 async function load(){if(loading)return;loading=true;try{
   const j=await jsonRequest(api);liveRevision=j.liveRevision;grid.replaceChildren();
   if(!j.scenes.length)grid.append(make('p','', 'No hay fondos cargados.'));
   for(const scene of j.scenes){
     const card=make('article','ud-scene-card'),preview=make('button','ud-scene-image'),image=make('img');
     preview.type='button';preview.setAttribute('aria-label','Ver '+scene.name+' completo');
     const src=api+'/'+encodeURIComponent(scene.id)+'/image';image.alt=scene.name;image.loading='lazy';image.src=src;preview.append(image);
     preview.onclick=()=>{dialogImage.src=src;dialogImage.alt=scene.name;dialogTitle.textContent=scene.name;dialog.showModal();};
     const row=make('div','ud-scene-row'),label=make('span','ud-scene-name',scene.name),buttons=make('div','ud-scene-buttons');
     const toggle=make('button','ud-scene-toggle',scene.enabled?'Activo':'Inactivo');toggle.type='button';toggle.setAttribute('aria-pressed',String(scene.enabled));
     toggle.onclick=async()=>{toggle.disabled=true;try{await jsonRequest(api+'/'+encodeURIComponent(scene.id),{method:'PATCH',headers:{'Content-Type':'application/json'},body:JSON.stringify({enabled:!scene.enabled})});setStatus('Cambios pendientes de aplicar.');await load();}catch(e){setStatus(e.message);}finally{toggle.disabled=false;}};
     const del=make('button','', 'Eliminar');del.type='button';
     del.onclick=async()=>{if(!confirm('¿Eliminar «'+scene.name+'» de la galería?'))return;del.disabled=true;try{await jsonRequest(api+'/'+encodeURIComponent(scene.id),{method:'DELETE'});setStatus('Cambios pendientes de aplicar.');await load();}catch(e){setStatus(e.message);}finally{del.disabled=false;}};
     buttons.append(toggle,del);row.append(label,buttons);card.append(preview,row);grid.append(card);
   }

  }catch(e){setStatus(e.message);}finally{loading=false;}
 }
 file.addEventListener('change',()=>{byId('udSceneFileName').textContent=file.files?.[0]?.name||'';});
 upload.onclick=async()=>{const f=file.files?.[0],n=name.value.trim();if(!f||!n){setStatus('Elegí un PNG y escribí su nombre.');return;}if(f.type!=='image/png'||f.size>20*1024*1024){setStatus('Se requiere un PNG de hasta 20 MB.');return;}
   upload.disabled=true;setStatus('Guardando imagen…');try{
     if(typeof createImageBitmap==='function'){const bitmap=await createImageBitmap(f);const width=bitmap.width,height=bitmap.height;bitmap.close();if(width<640||height<360||width>4096||height>3072||width/height<1.30||width/height>2.40)throw Error('PNG horizontal entre 640×360 y 4096×3072.');}
     await jsonRequest(api+'?name='+encodeURIComponent(n),{method:'POST',headers:{'Content-Type':'image/png'},body:f});file.value='';byId('udSceneFileName').textContent='';name.value='';setStatus('Imagen guardada. Activala y aplicá los cambios.');await load();}catch(e){setStatus(e.message);}finally{upload.disabled=false;}
 };
 apply.onclick=async()=>{if(!confirm('¿Aplicar los fondos seleccionados al menú público?'))return;apply.disabled=true;setStatus('Aplicando fondos…');try{
   const j=await jsonRequest(api+'/apply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:true,expectedRevision:liveRevision})});liveRevision=j.revision;setStatus(j.active+' fondo(s) activos en el menú.');
  }catch(e){setStatus(e.message);}finally{apply.disabled=false;}
 };
 byId('udSceneCloseFull').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{dialogImage.removeAttribute('src');});
 document.querySelector('[data-view="menu-scenes"]')?.addEventListener('click',()=>{load();});
 // La primera carga se difiere hasta que se abre la pestaña.
})();
