/* Universal Duels — selector visual común a Salas y Entrenamiento. */
(function(global){
'use strict';
function isComplete(t,catalog){return !!t&&Array.isArray(t.ids)&&Array.isArray(t.items)&&t.ids.length===8&&t.items.length===3&&t.ids.every(Boolean)&&t.items.every(Boolean)&&new Set(t.ids).size===8&&new Set(t.items).size===3&&t.ids.every(id=>!!catalog?.entities?.[id])&&t.items.every(id=>!!catalog?.items?.[id]);}
function create(opts){
 const root=document.getElementById(opts.mount);if(!root)return null;
 const catalog=()=>opts.catalog(), rev=()=>opts.revision()||'';
 const count=opts.format==='quick'?5:8,itemCount=opts.format==='quick'?2:3;
 const draft={ids:Array(count).fill(null),items:Array(itemCount).fill(null)};
 const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const src=(id,kind)=>{const c=catalog();const o=c?.[kind==='items'?'items':'entities']?.[id],sprite=o?.definition?.spriteId;
  return sprite?(kind==='items'?'/api/item-sprites/':'/api/sprites/')+encodeURIComponent(sprite)+'?revision='+encodeURIComponent(rev()):'';};
 const name=(id,kind)=>catalog()?.[kind==='items'?'items':'entities']?.[id]?.name||'';
 const complete=t=>count===8?isComplete(t,catalog()):!!t&&t.ids?.length===count&&t.items?.length===itemCount&&t.ids.every(id=>catalog()?.entities?.[id])&&t.items.every(id=>catalog()?.items?.[id])&&new Set(t.ids).size===count&&new Set(t.items).size===itemCount;
 let chooserSlot=null,listOpen=false,token=0,disabled=false;
 root.classList.add('ud-team-chooser');
 root.innerHTML=`<div class="ud-chooser-top"><button type="button" class="ud-chooser-saved" data-action="saved">Seleccionar equipo</button><span class="ud-chooser-count" data-count>0/8 · 0/3</span></div>
  <div class="ud-chooser-visual"><div class="ud-team-slot-grid" data-chars></div><div class="ud-team-item-grid" data-items></div></div>
  <div class="ud-chooser-actions"><button type="button" class="primary" data-action="done">${escape(opts.doneLabel||'Listo')}</button><span class="ud-chooser-error" role="status" data-error></span></div>
  <div class="ud-chooser-overlay" data-list-overlay hidden><div class="ud-chooser-dialog"><header><strong>Equipos</strong><button type="button" data-action="close-list">Cerrar</button></header><div data-list class="ud-chooser-list"></div></div></div>
  <div class="ud-chooser-overlay" data-picker-overlay hidden><div class="ud-chooser-dialog ud-chooser-picker"><header><strong data-picker-title>Seleccionar</strong><button type="button" data-action="close-picker">Cerrar</button></header><iframe data-picker-frame title="Catálogo de selección"></iframe></div></div>`;
 const q=s=>root.querySelector(s),message=s=>{q('[data-error]').textContent=s||'';};
 function paintSlot(id,kind,i){const label=name(id,kind),url=src(id,kind);const button=document.createElement('button');button.type='button';button.className='ud-team-slot ud-chooser-slot';button.dataset.kind=kind;button.dataset.index=String(i);button.setAttribute('aria-label',label?'Cambiar '+label:'Agregar '+(kind==='items'?'consumible':'personaje'));
  if(url){if(kind==='items'){const img=new Image();img.src=url;img.alt='';img.loading='lazy';img.className='ud-team-consumable';button.append(img);}else{const span=document.createElement('span');span.className='ud-sprite-preview';span.dataset.view='front';const img=new Image();img.src=url;img.alt='';img.loading='lazy';img.className='battle-sprite-sheet';span.append(img);button.append(span);}}
  else if(id){const txt=document.createElement('span');txt.textContent=label||id;button.append(txt);}else{const plus=document.createElement('span');plus.className='ud-team-add';plus.textContent='+';button.append(plus);}
  if(id){const x=document.createElement('span');x.className='ud-team-remove';x.textContent='×';x.setAttribute('aria-label','Quitar '+label);x.dataset.remove=kind+':'+i;button.append(x);}
  button.disabled=disabled;return button;}
 function draw(){q('[data-chars]').dataset.format=opts.format||'normal';q('[data-items]').dataset.format=opts.format||'normal';q('[data-chars]').replaceChildren(...draft.ids.map((id,i)=>paintSlot(id,'entities',i)));q('[data-items]').replaceChildren(...draft.items.map((id,i)=>paintSlot(id,'items',i)));q('[data-count]').textContent=draft.ids.filter(Boolean).length+'/'+count+' · '+draft.items.filter(Boolean).length+'/'+itemCount;q('[data-action=done]').disabled=disabled||!complete(draft);global.UDSprites?.mount(root);}
 function setData(t){draft.ids=Array.from({length:count},(_,i)=>t?.ids?.[i]||null);draft.items=Array.from({length:itemCount},(_,i)=>t?.items?.[i]||null);message('');draw();}
 function getData(){return{ids:[...draft.ids],items:[...draft.items]};}
 function card(t){const box=document.createElement('article');box.className='ud-team-card ud-chooser-card';const h=document.createElement('h3');h.textContent=t.name;box.append(h);const line=document.createElement('div');line.className='ud-team-card-content';const visual=document.createElement('div');visual.className='ud-team-card-visual';const chars=document.createElement('div');chars.className='ud-team-slot-grid';const items=document.createElement('div');items.className='ud-team-item-grid';
  chars.dataset.format=opts.format||'normal';items.dataset.format=opts.format||'normal';for(let i=0;i<count;i++){const v=paintSlot(t.ids?.[i],'entities',i);v.disabled=true;v.querySelector('[data-remove]')?.remove();chars.append(v);}for(let i=0;i<itemCount;i++){const v=paintSlot(t.items?.[i],'items',i);v.disabled=true;v.querySelector('[data-remove]')?.remove();items.append(v);}visual.append(chars,items);line.append(visual);const use=document.createElement('button');use.type='button';use.textContent='Usar';use.className='primary ud-chooser-use';use.disabled=!complete(t);use.onclick=()=>{setData(t);closeList();};line.append(use);box.append(line);return box;}
 function closeList(){listOpen=false;q('[data-list-overlay]').hidden=true;}
 async function openList(){const t=++token;const target=q('[data-list]');target.textContent='Cargando…';q('[data-list-overlay]').hidden=false;listOpen=true;
  try{const teams=await opts.loadTeams();if(!listOpen||token!==t)return;target.replaceChildren();const valid=Array.isArray(teams)?teams.filter(x=>x&&typeof x.name==='string'):[];if(!valid.length)target.textContent='No hay equipos guardados.';else for(const entry of valid)target.append(card(entry));global.UDSprites?.mount(target);}catch(e){if(t===token)target.textContent='No se pudieron cargar los equipos.';}}
 function closePicker(){chooserSlot=null;q('[data-picker-overlay]').hidden=true;q('[data-picker-frame]').removeAttribute('src');}
 function openPicker(kind,index){chooserSlot={kind,index};q('[data-picker-title]').textContent=kind==='items'?'Consumibles':'Personajes';q('[data-picker-overlay]').hidden=false;q('[data-picker-frame]').src='/catalog.html?picker='+(kind==='items'?'consumable':'character')+'&slot='+index;}
 function receive(event){if(!chooserSlot||q('[data-picker-overlay]').hidden||event.origin!==location.origin||event.source!==q('[data-picker-frame]').contentWindow||event.data?.type!=='ud-team-picker-select')return;
  const {kind,index}=chooserSlot;const id=String(event.data.id||''),category=kind==='items'?'items':'entities',store=kind==='items'?draft.items:draft.ids;
  if(event.data.category!==category||Number(event.data.slot)!==index)return;if(!catalog()?.[category]?.[id]){message('Todavía no has desbloqueado este contenido.');return;}
  if(store.some((x,i)=>x===id&&i!==index)){message('Ya está seleccionado.');return;}
  store[index]=id;closePicker();message('');draw();}
 global.addEventListener('message',receive);
 const clickHandler=event=>{const remove=event.target.closest('[data-remove]');if(remove){event.preventDefault();const [kind,i]=remove.dataset.remove.split(':');draft[kind==='items'?'items':'ids'][Number(i)]=null;message('');draw();return;}
  const slot=event.target.closest('[data-kind][data-index]');if(slot&&!disabled){openPicker(slot.dataset.kind,Number(slot.dataset.index));return;}
  const action=event.target.closest('[data-action]')?.dataset.action;if(action==='saved')openList();else if(action==='close-list')closeList();else if(action==='close-picker')closePicker();else if(action==='done'){if(!complete(draft)){message('Completá '+count+' personajes y '+itemCount+' consumibles.');return;}Promise.resolve().then(()=>opts.onDone(getData())).catch(err=>message(err.message||'No se pudo elegir el equipo.'));}};root.addEventListener('click',clickHandler);
 if(opts.initial)setData(opts.initial);else draw();
 return{setData,getData,draw,openList,setDisabled:value=>{disabled=!!value;draw();},isComplete:()=>complete(draft),destroy:()=>{global.removeEventListener('message',receive);root.removeEventListener('click',clickHandler);root.replaceChildren();}};
}
global.UDTeamChooser={create,isComplete};
})(window);
