/* Alpha 0.9 — Team Builder (reutiliza el Catálogo publicado en un iframe de selección). */
const UD_TEAM_MAX = 5;
const UD_QUICK_TEAM_MAX=3;
let udBuilderFormat='normal';
const udTeamFormat=t=>t?.format==='quick'?'quick':'normal';
const udFormatCap=format=>format==='quick'?UD_QUICK_TEAM_MAX:UD_TEAM_MAX;
const udCountFormat=(teams,format)=>teams.filter(t=>udTeamFormat(t)===format).length;
const udFormatSlots=t=>udTeamFormat(t)==='quick'?4:8;
const udFormatItems=t=>udTeamFormat(t)==='quick'?3:3;
let udBuilderDraft = null;
let udBuilderEditing = null;
let udBuilderPicker = null;
const udTeamSlotsCount = 8;
const udItemSlotsCount = 3;
const udTeamSafeName = s => String(s || '').trim();
const udTeamFullIds = t => Array.from({length:udFormatSlots(t)},(_,i)=>t?.ids?.[i] || null);
const udTeamFullItems = t => Array.from({length:udFormatItems(t)},(_,i)=>t?.items?.[i] || null);
const udTeamCharacterIds = t => udTeamFullIds(t).filter(Boolean);
const udTeamConsumableIds = t => udTeamFullItems(t).filter(Boolean);
function udIsFormatComplete(t){
 const ids=udTeamCharacterIds(t),items=udTeamConsumableIds(t);
 return ids.length===udFormatSlots(t)&&new Set(ids).size===ids.length&&ids.every(id=>!!catalog?.entities?.[id])&&items.length===udFormatItems(t)&&new Set(items).size===items.length&&items.every(id=>!!catalog?.items?.[id]);
}
// Existing private and practice selectors remain normal-format only.
function udIsTeamComplete(t){return udTeamFormat(t)==='normal'&&udIsFormatComplete(t);}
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
 const visual=document.createElement('div');visual.className=editable?'ud-team-edit-layout':'ud-team-card-visual';visual.dataset.format=udTeamFormat(t);
 const chars=document.createElement('div');chars.className='ud-team-slot-grid';chars.dataset.format=udTeamFormat(t);
 udTeamFullIds(t).forEach((id,i)=>{const slot=udTeamSpriteSlot(id,'entities',editable,i);if(i<2){slot.dataset.starter=String(i+1);slot.title+=(i===0?' · Inicial Singles/Doubles':' · Inicial Doubles');}chars.append(slot);});
 const items=document.createElement('div');items.className='ud-team-item-grid';items.dataset.format=udTeamFormat(t);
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
 const all=udSavedTeams(),formatTeams=all.filter(t=>udTeamFormat(t)===udBuilderFormat);
 const list=formatTeams.filter(t=>udTeamSearchMatch(t,$('udTeamSearch').value.trim()));
 const counter=$('udTeamCount');if(counter)counter.textContent=formatTeams.length+'/'+udFormatCap(udBuilderFormat);
 for(const button of document.querySelectorAll('[data-ud-team-format]'))button.setAttribute('aria-pressed',String(button.dataset.udTeamFormat===udBuilderFormat));
 const root=$('udTeamCards');root.replaceChildren();
 if(!list.length){const el=document.createElement('p');el.className='ud-team-team-empty';el.textContent=formatTeams.length?'No hay equipos que coincidan.':'Todavía no tenés equipos guardados.';root.append(el);}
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
 const create=$('udTeamCreate');create.disabled=udCountFormat(all,'normal')>=UD_TEAM_MAX&&udCountFormat(all,'quick')>=UD_QUICK_TEAM_MAX;
 create.title='';
}
function udShowBuilder(){
 $('home').classList.add('hidden');$('teamBuilder').classList.remove('hidden');
 $('udTeamListView').classList.remove('hidden');$('udTeamEditView').classList.add('hidden');
 $('udTeamSearch').value='';udRenderTeamSelectors();udRenderBuilder();
}
function udBuilderOpenEdit(name=null,format=udBuilderFormat){
 const previous=name?udSavedTeams().find(t=>t.name===name):null;
 if(name&&!previous)return;
 format=previous?udTeamFormat(previous):format;
 if(!previous&&udCountFormat(udSavedTeams(),format)>=udFormatCap(format))return udBuilderMessage('Límite de equipos alcanzado.');
 udBuilderFormat=format;udBuilderEditing=previous?.name||null;
 const source=previous||{format};
 udBuilderDraft={name:previous?.name||'',format,ids:udTeamFullIds(source),items:udTeamFullItems(source)};
 $('udBuilderName').value=udBuilderDraft.name;
 $('udTeamEditHeading').textContent=previous?'Editar equipo':'Crear nuevo equipo';
 $('udTeamListView').classList.add('hidden');$('udTeamEditView').classList.remove('hidden');
 udBuilderEditMessage('');udRenderBuilderEdit();
}
function udRenderBuilderEdit(){
 if(!udBuilderDraft)return;
 $('udTeamEditCount').textContent=udTeamCharacterIds(udBuilderDraft).length+' / '+udFormatSlots(udBuilderDraft)+' personajes · '+udTeamConsumableIds(udBuilderDraft).length+' / '+udFormatItems(udBuilderDraft)+' consumibles';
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
 if(window.udBetaProgress&&!window.udBetaProgress[category==='items'?'items':'characters'].includes(choice)){udBuilderEditMessage('Todavía no has desbloqueado este contenido.');return;}
 if(udBuilderDraft[store].some((x,i)=>x===choice&&i!==index)){udBuilderEditMessage('Ese '+(category==='items'?'consumible':'personaje')+' ya está en el equipo.');return;}
 udBuilderDraft[store][index]=choice;udBuilderClosePicker();udBuilderEditMessage('');udRenderBuilderEdit();
});
function udPersistSavedTeams(next,successText){
 if(window.udBetaSaveTeams&&window.udBetaProgress?.story?.completed){window.udBetaSaveTeams(next).then(()=>{udRenderTeamSelectors();udRenderBuilder();udBuilderMessage(successText);}).catch(err=>{udRenderBuilder();udBuilderMessage(err.message);});return;}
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
 if(!udIsFormatComplete(udBuilderDraft)&&!confirm('Tu equipo no está completo, por lo que no podrás usarlo en combates.\n\n¿Querés guardarlo igualmente?'))return;
 const next=existing.filter(t=>t.name!==udBuilderEditing);
 if(udCountFormat(next,udBuilderDraft.format)>=udFormatCap(udBuilderDraft.format))return udBuilderEditMessage('Límite de equipos alcanzado.');
 const saved={name,format:udBuilderDraft.format,ids:udTeamFullIds(udBuilderDraft),items:udTeamFullItems(udBuilderDraft)};next.push(saved);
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
 const list=udSavedTeams();
 const original=list.find(t=>t.name===name);if(!original)return;
 if(udCountFormat(list,udTeamFormat(original))>=udFormatCap(udTeamFormat(original)))return udBuilderMessage('Límite de equipos alcanzado.');
 let suffix=' (copia)',n=2,copyName='';
 do{copyName=name.slice(0,36-suffix.length).trimEnd()+suffix;if(!list.some(t=>t.name.toLowerCase()===copyName.toLowerCase()))break;suffix=` (copia ${n++})`;}while(n<=99);
 if(list.some(t=>t.name.toLowerCase()===copyName.toLowerCase()))return udBuilderMessage('No se puede generar un nombre para la copia.');
 udPersistSavedTeams([...list,{name:copyName,format:udTeamFormat(original),ids:udTeamFullIds(original),items:udTeamFullItems(original)}],'Equipo duplicado.');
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
for(const button of document.querySelectorAll('[data-ud-team-format]'))button.onclick=()=>{udBuilderFormat=button.dataset.udTeamFormat;udRenderBuilder();};
$('udTeamCreate').onclick=()=>{const list=udSavedTeams();for(const b of document.querySelectorAll('[data-ud-create-format]'))b.disabled=udCountFormat(list,b.dataset.udCreateFormat)>=udFormatCap(b.dataset.udCreateFormat);$('udTeamFormatPicker').showModal();};
for(const button of document.querySelectorAll('[data-ud-create-format]'))button.onclick=()=>{$('udTeamFormatPicker').close();udBuilderOpenEdit(null,button.dataset.udCreateFormat);};
$('udTeamFormatClose').onclick=()=>$('udTeamFormatPicker').close();
$('udTeamSearch').oninput=udRenderBuilder;
$('udBuilderSave').onclick=udBuilderSave;
$('udBuilderCancel').onclick=udBuilderCancel;
$('udTeamPickerClose').onclick=udBuilderClosePicker;
