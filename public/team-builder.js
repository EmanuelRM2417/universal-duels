/* Alpha 0.9 — Team Builder (reutiliza el Catálogo publicado en un iframe de selección). */
const UD_TEAM_MAX = 5;
let udBuilderDraft = null;
let udBuilderEditing = null;
let udBuilderPicker = null;
const udTeamSlotsCount = 8;
const udItemSlotsCount = 3;
const udTeamSafeName = s => String(s || '').trim();
const udTeamFullIds = t => Array.from({length:udTeamSlotsCount},(_,i)=>t?.ids?.[i] || null);
const udTeamFullItems = t => Array.from({length:udItemSlotsCount},(_,i)=>t?.items?.[i] || null);
const udTeamCharacterIds = t => udTeamFullIds(t).filter(Boolean);
const udTeamConsumableIds = t => udTeamFullItems(t).filter(Boolean);
function udIsTeamComplete(t){
 const ids = udTeamCharacterIds(t), items = udTeamConsumableIds(t);
 return ids.length === 8 && new Set(ids).size === 8 && ids.every(id=>!!catalog?.entities?.[id]) &&
   items.length === 3 && new Set(items).size === 3 && items.every(id=>!!catalog?.items?.[id]);
}
function udSavedTeams(){
 try{
   const stored = JSON.parse(localStorage.getItem(udTeamsKey) || '[]');
   return Array.isArray(stored)?stored.filter(t=>typeof t?.name==='string'&&Array.isArray(t.ids)):[];
 }catch{return [];}
}
function udRenderTeamSelectors(){
 const choices = udSavedTeams().filter(udIsTeamComplete);
 const sel = $('udLobbyTeams');if(!sel)return;
 const previous=sel.value;
 sel.replaceChildren(new Option('Elegir equipo',''));
 for(const t of choices)sel.add(new Option(t.name,t.name));
 sel.value=choices.some(t=>t.name===previous)?previous:'';
}
function udBuilderMessage(s){const v=$('udBuilderStatus');if(v)v.textContent=s;}
function udBuilderEditMessage(s){const v=$('udTeamEditStatus');if(v)v.textContent=s;}
function udTeamSpriteSlot(id,category,editable,index){
 const entry=category==='entities'?catalog?.entities?.[id]:catalog?.items?.[id];
 const slot=document.createElement(editable?'button':'div');slot.className='ud-team-slot';
 slot.title=editable?(entry?`Cambiar ${category==='items'?'consumible':'personaje'}: ${entry.name}`:`Añadir ${category==='items'?'consumible':'personaje'}`):(entry?.name||'Vacío');
 if(editable){slot.type='button';slot.dataset.udTeamSlot=category;slot.dataset.udTeamIndex=String(index);slot.setAttribute('aria-label',slot.title);}
 if(entry){
   if(category==='items'){
     const sprite=entry.definition?.spriteId;
     if(sprite){const img=document.createElement('img');img.alt='';img.loading='lazy';img.className='ud-team-consumable';img.src='/api/item-sprites/'+encodeURIComponent(sprite)+'?revision='+encodeURIComponent(revision);slot.append(img);}
   }else{
     const sprite=entry.definition?.spriteId;
     if(sprite){const preview=document.createElement('span');preview.className='ud-sprite-preview';preview.dataset.view='front';const img=document.createElement('img');img.className='battle-sprite-sheet';img.alt='';img.loading='lazy';img.src='/api/sprites/'+encodeURIComponent(sprite)+'?revision='+encodeURIComponent(revision);preview.append(img);slot.append(preview);}
   }
 }else if(editable){const plus=document.createElement('span');plus.className='ud-team-add';plus.textContent='+';plus.setAttribute('aria-hidden','true');slot.append(plus);}
 if(editable){
   slot.onclick=()=>udBuilderOpenPicker(category,index);
   if(entry){const remove=document.createElement('span');remove.className='ud-team-remove';remove.textContent='×';remove.title='Quitar';remove.setAttribute('role','button');remove.setAttribute('tabindex','0');remove.setAttribute('aria-label','Quitar '+entry.name);
     remove.onclick=e=>{e.preventDefault();e.stopPropagation();udBuilderDraft[category==='entities'?'ids':'items'][index]=null;udRenderBuilder();};
     remove.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();remove.click();}};slot.append(remove);
   }
 }
 return slot;
}
function udTeamVisual(t,editable=false){
 const visual=document.createElement('div');visual.className=editable?'ud-team-edit-layout':'ud-team-card-visual';
 const chars=document.createElement('div');chars.className='ud-team-slot-grid';
 udTeamFullIds(t).forEach((id,i)=>chars.append(udTeamSpriteSlot(id,'entities',editable,i)));
 const items=document.createElement('div');items.className='ud-team-item-grid';
 udTeamFullItems(t).forEach((id,i)=>items.append(udTeamSpriteSlot(id,'items',editable,i)));
 visual.append(chars,items);return visual;
}
function udTeamSearchMatch(t,q){
 if(!q)return true;
 const names=[t.name,...udTeamCharacterIds(t).map(id=>catalog?.entities?.[id]?.name||''),...udTeamConsumableIds(t).map(id=>catalog?.items?.[id]?.name||'')];
 const fold=v=>String(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es');
 return names.some(n=>fold(n).includes(fold(q)));
}
function udRenderBuilder(){
 const list=udSavedTeams().filter(t=>udTeamSearchMatch(t,$('udTeamSearch').value.trim()));
 const counter=$('udTeamCount');if(counter)counter.textContent=udSavedTeams().length+'/'+UD_TEAM_MAX;
 const root=$('udTeamCards');root.replaceChildren();
 if(!list.length){const el=document.createElement('p');el.className='ud-team-team-empty';el.textContent=udSavedTeams().length?'No hay equipos que coincidan.':'Todavía no tenés equipos guardados.';root.append(el);}
 for(const t of list){const card=document.createElement('article');card.className='ud-team-card';
   const name=document.createElement('h3');name.textContent=t.name;card.append(name);
   const content=document.createElement('div');content.className='ud-team-card-content';content.append(udTeamVisual(t));
   const actions=document.createElement('div');actions.className='ud-team-card-actions';
   for(const [label,fn,css] of [['Editar',()=>udBuilderOpenEdit(t.name),''],['Duplicar',()=>udBuilderDuplicate(t.name),''],['Borrar',()=>udBuilderDelete(t.name),'ud-team-delete']]){
     const button=document.createElement('button');button.type='button';button.className=css;button.textContent=label;button.onclick=fn;actions.append(button);
   }
   content.append(actions);card.append(content);root.append(card);
 }
 window.UDSprites?.mount(root);
 const create=$('udTeamCreate');create.disabled=udSavedTeams().length>=UD_TEAM_MAX;
 create.title='';
}
function udShowBuilder(){
 $('home').classList.add('hidden');$('teamBuilder').classList.remove('hidden');
 $('udTeamListView').classList.remove('hidden');$('udTeamEditView').classList.add('hidden');
 $('udTeamSearch').value='';udRenderTeamSelectors();udRenderBuilder();
}
function udBuilderOpenEdit(name=null){
 const previous=name?udSavedTeams().find(t=>t.name===name):null;
 if(name&&!previous)return;
 if(!previous&&udSavedTeams().length>=UD_TEAM_MAX)return udBuilderMessage('Máximo de cinco equipos.');
 udBuilderEditing=previous?.name||null;
 udBuilderDraft={name:previous?.name||'',ids:udTeamFullIds(previous),items:udTeamFullItems(previous)};
 $('udBuilderName').value=udBuilderDraft.name;
 $('udTeamEditHeading').textContent=previous?'Editar equipo':'Crear nuevo equipo';
 $('udTeamListView').classList.add('hidden');$('udTeamEditView').classList.remove('hidden');
 udBuilderEditMessage('');udRenderBuilderEdit();
}
function udRenderBuilderEdit(){
 if(!udBuilderDraft)return;
 $('udTeamEditCount').textContent=udTeamCharacterIds(udBuilderDraft).length+' / 8 personajes · '+udTeamConsumableIds(udBuilderDraft).length+' / 3 consumibles';
 const visual=udTeamVisual(udBuilderDraft,true);
 $('udBuilderSlots').replaceWith(visual.children[0]);$('udBuilderObjects').replaceWith(visual.children[0]);
 const slots=$('udTeamEditView').querySelector('.ud-team-slot-grid');slots.id='udBuilderSlots';
 const items=$('udTeamEditView').querySelector('.ud-team-item-grid');items.id='udBuilderObjects';
 window.UDSprites?.mount($('udTeamEditView'));
}
function udBuilderOpenPicker(category,index){
 if(!udBuilderDraft)return;
 udBuilderPicker={category,index};
 $('udTeamPickerTitle').textContent=category==='items'?'Seleccionar consumible':'Seleccionar personaje';
 $('udTeamPicker').hidden=false;
 const kind=category==='items'?'consumable':'character';
 $('udTeamPickerFrame').src='/catalog.html?picker='+kind+'&slot='+index;
}
function udBuilderClosePicker(){udBuilderPicker=null;$('udTeamPicker').hidden=true;$('udTeamPickerFrame').removeAttribute('src');}
window.addEventListener('message',e=>{
 if(e.origin!==location.origin||e.source!==$('udTeamPickerFrame').contentWindow||e.data?.type!=='ud-team-picker-select')return;
 if(!udBuilderDraft||!udBuilderPicker||e.data.category!==udBuilderPicker.category||Number(e.data.slot)!==udBuilderPicker.index)return;
 const {category,index}=udBuilderPicker,choice=e.data.id,store=category==='entities'?'ids':'items';
 if(!catalog?.[category]?.[choice])return;
 if(udBuilderDraft[store].some((x,i)=>x===choice&&i!==index)){udBuilderEditMessage('Ese '+(category==='items'?'consumible':'personaje')+' ya está en el equipo.');return;}
 udBuilderDraft[store][index]=choice;udBuilderClosePicker();udBuilderEditMessage('');udRenderBuilderEdit();
});
function udPersistSavedTeams(next,successText){
 localStorage.setItem(udTeamsKey,JSON.stringify(next));udRenderTeamSelectors();udRenderBuilder();udBuilderMessage(successText);
 udSaveAccountTeams(next).catch(err=>udBuilderMessage('Guardado en este navegador, pero falló la sincronización: '+err.message));
}
function udBuilderSave(){
 if(!udBuilderDraft)return;
 const name=udTeamSafeName($('udBuilderName').value),ids=udTeamCharacterIds(udBuilderDraft),items=udTeamConsumableIds(udBuilderDraft),existing=udSavedTeams();
 if(!name)return udBuilderEditMessage('Escribí un nombre para el equipo.');
 if(ids.length===0&&items.length===0)return udBuilderEditMessage('Añadí al menos un personaje o consumible antes de guardar.');
 if(new Set(ids).size!==ids.length||new Set(items).size!==items.length)return udBuilderEditMessage('No se pueden repetir personajes ni consumibles.');
 if(existing.some(t=>t.name.toLowerCase()===name.toLowerCase()&&t.name!==udBuilderEditing))return udBuilderEditMessage('Ya existe un equipo con ese nombre.');
 if(!udIsTeamComplete(udBuilderDraft)&&!confirm('Tu equipo no está completo, por lo que no podrás usarlo en combates.\n\n¿Querés guardarlo igualmente?'))return;
 const next=existing.filter(t=>t.name!==udBuilderEditing);
 if(next.length>=UD_TEAM_MAX)return udBuilderEditMessage('Máximo de cinco equipos.');
 const saved={name,ids:udTeamFullIds(udBuilderDraft),items:udTeamFullItems(udBuilderDraft)};next.push(saved);
 const wasSelected=!!udBuilderEditing && localStorage.getItem(udSelectedKey)===udBuilderEditing;
 if(wasSelected){
   if(udIsTeamComplete(saved))localStorage.setItem(udSelectedKey,name);
   else{localStorage.removeItem(udSelectedKey);localStorage.removeItem('ud-alpha-team');team=[];teamSaved=false;}
 }
 if(udIsTeamComplete(saved)){
  team=udTeamCharacterIds(saved);localStorage.setItem('ud-alpha-team',JSON.stringify(team));udChooseSavedItems(udTeamConsumableIds(saved));localStorage.setItem(udSelectedKey,name);
 }
 udBuilderDraft=null;udBuilderEditing=null;$('udTeamEditView').classList.add('hidden');$('udTeamListView').classList.remove('hidden');
 udPersistSavedTeams(next,'Equipo guardado.');
}
function udBuilderDuplicate(name){
 const list=udSavedTeams();if(list.length>=UD_TEAM_MAX)return udBuilderMessage('Máximo de cinco equipos.');
 const original=list.find(t=>t.name===name);if(!original)return;
 let suffix=' (copia)',n=2,copyName='';
 do{copyName=name.slice(0,36-suffix.length).trimEnd()+suffix;if(!list.some(t=>t.name.toLowerCase()===copyName.toLowerCase()))break;suffix=` (copia ${n++})`;}while(n<=99);
 if(list.some(t=>t.name.toLowerCase()===copyName.toLowerCase()))return udBuilderMessage('No se puede generar un nombre para la copia.');
 udPersistSavedTeams([...list,{name:copyName,ids:udTeamFullIds(original),items:udTeamFullItems(original)}],'Equipo duplicado.');
}
function udBuilderDelete(name){
 if(!confirm('¿Eliminar el equipo "'+name+'"? Esta acción no se puede deshacer.'))return;
 const next=udSavedTeams().filter(t=>t.name!==name);
 if(localStorage.getItem(udSelectedKey)===name){localStorage.removeItem(udSelectedKey);localStorage.removeItem('ud-alpha-team');team=[];teamSaved=false;}
 udPersistSavedTeams(next,'Equipo eliminado.');
}
function udBuilderCancel(){
 udBuilderDraft=null;udBuilderEditing=null;udBuilderClosePicker();
 $('udTeamEditView').classList.add('hidden');$('udTeamListView').classList.remove('hidden');udRenderBuilder();
}
$('udHomeTeams').onclick=udShowBuilder;
$('udBuilderBack').onclick=()=>{udBuilderClosePicker();$('teamBuilder').classList.add('hidden');$('home').classList.remove('hidden');};
$('udTeamCreate').onclick=()=>udBuilderOpenEdit();
$('udTeamSearch').oninput=udRenderBuilder;
$('udBuilderSave').onclick=udBuilderSave;
$('udBuilderCancel').onclick=udBuilderCancel;
$('udTeamPickerClose').onclick=udBuilderClosePicker;
