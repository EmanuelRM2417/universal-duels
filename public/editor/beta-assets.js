(()=>{'use strict';
 const root=document.getElementById('udBetaAssets');if(!root)return;
 const $=id=>document.getElementById(id),grid=$('udBetaAssetsGrid'),status=$('udBetaAssetsStatus'),apply=$('udBetaAssetsApply'),api='/editor-api/beta-assets';
 const labels={casual:'Partida casual',practice:'Partida de práctica',private:'Partida privada',quick:'Partida rápida',normal:'Partida normal',singles:'Singles',doubles:'Doubles',portal:'Portal de invocación',mass:'Masa cósmica'};
 let revision=null,loading=false;
 const el=(tag,text)=>{const n=document.createElement(tag);if(text)n.textContent=text;return n;};
 async function request(path,options){const res=await fetch(api+path,{cache:'no-store',...options}),data=await res.json();if(!res.ok||!data.ok)throw Error(data.error||'No se pudo completar.');return data;}
 async function load(){if(loading)return;loading=true;try{const data=await request('');revision=data.revision;grid.replaceChildren();
   for(const [id,label] of Object.entries(labels)){
    const card=el('article'),heading=el('h3',label),preview=el('div');preview.className='ud-beta-asset-preview';
    if(data.assets[id]){const image=el('img');image.alt=label;image.src=api+'/'+id+'?v='+Date.now();preview.append(image);}
    const input=el('input');input.type='file';input.accept=id==='portal'?'image/gif':'image/png,image/gif';input.setAttribute('aria-label',label);
    const save=el('button','Guardar'),remove=el('button','Quitar');save.type=remove.type='button';remove.disabled=!data.assets[id];
    save.onclick=async()=>{const f=input.files?.[0];if(!f)return;save.disabled=true;try{await request('/'+id,{method:'PUT',headers:{'Content-Type':f.type},body:f});status.textContent='Recurso guardado en borrador.';await load();}catch(e){status.textContent=e.message;}finally{save.disabled=false;}};
    remove.onclick=async()=>{if(!confirm('¿Quitar '+label+'?'))return;try{await request('/'+id,{method:'DELETE'});status.textContent='Cambio pendiente de aplicar.';await load();}catch(e){status.textContent=e.message;}};
    card.append(heading,preview,input,save,remove);grid.append(card);
   }
  }catch(e){status.textContent=e.message;}finally{loading=false;}}
 apply.onclick=async()=>{if(!confirm('¿Aplicar los recursos Beta al público?'))return;apply.disabled=true;try{const data=await request('/apply',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:true,expectedRevision:revision})});revision=data.revision;status.textContent='Recursos publicados.';}catch(e){status.textContent=e.message;}finally{apply.disabled=false;}};
 document.querySelector('[data-view="beta-assets"]')?.addEventListener('click',load);
 if(location.hash==='#beta-assets')load();
})();
