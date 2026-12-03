/* Guest story: loaded only by the authorized Beta variant. */
(async()=>{
 const api=async(path,body)=>{const r=await fetch('/api/beta-story/'+path,{cache:'no-store',credentials:'same-origin',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});const d=await r.json();if(!r.ok)throw Error(d.error||'No disponible.');return d;};
 document.getElementById('udTutorialOpen')?.setAttribute('hidden','');
 const status=await fetch('/api/dev-preview/status',{cache:'no-store'}).then(r=>r.json()).catch(()=>null);if(!status?.active)return;
 const dialog=document.createElement('dialog');dialog.id='udStoryDialog';dialog.setAttribute('aria-labelledby','udStorySpeaker');document.body.append(dialog);
 const style=document.createElement('style');style.textContent=`
#udStoryDialog{box-sizing:border-box;color:#f8f5e9;background:#172032;border:2px solid #b9a979;border-radius:2px;width:min(720px,94vw);max-height:88dvh;overflow:auto;padding:clamp(12px,2.5vw,24px);box-shadow:0 0 0 4px #0e1525,0 18px 70px #000a;font:inherit}
#udStoryDialog::backdrop{background:#080f1eb3}
#udStoryDialog h2{margin:0 0 8px;font-size:clamp(16px,2.5vw,22px);color:#f1d68d;letter-spacing:.025em}
#udStoryDialog p{line-height:1.45;margin:0;white-space:pre-line;font-size:clamp(14px,2vw,17px);text-align:left;overflow-wrap:break-word}
#udStoryDialog .ud-story-head{display:grid;grid-template-columns:clamp(58px,16vw,112px) minmax(0,1fr);gap:clamp(10px,2vw,20px);align-items:center;margin-bottom:14px}
#udStoryDialog .ud-sprite-preview{display:block;position:relative;aspect-ratio:1;width:100%;max-height:112px;overflow:hidden;background:#101829;border:1px solid #39435a}
#udStoryDialog .ud-sprite-preview img,#udStoryDialog canvas{width:100%;height:100%;object-fit:contain;image-rendering:pixelated}
#udStoryDialog .ud-idle-ready .ud-sprite-rendered,#udStoryDialog .ud-idle-ready .battle-sprite-sheet{display:none}
#udStoryDialog .ud-sprite-preview .ud-idle-gif{position:absolute;inset:0;object-position:center bottom}
#udStoryDialog .ud-story-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(106px,100%),1fr));gap:9px;max-height:42dvh;overflow:auto;padding:3px;margin:10px 0 14px;overscroll-behavior:contain}
#udStoryDialog button{font:inherit;cursor:pointer;color:#f5f3ea;background:#253249;border:1px solid #56637b;padding:9px 12px;border-radius:2px}
#udStoryDialog .ud-story-grid button{position:relative;display:flex;flex-direction:column;align-items:stretch;gap:7px;padding:7px;min-width:0;box-shadow:2px 3px 0 #0b111e;text-align:center}
#udStoryDialog .ud-story-grid strong{font-size:clamp(11px,1.5vw,13px);line-height:1.25;overflow-wrap:break-word}
#udStoryDialog button[aria-pressed=true]{border-color:#f1d68d;box-shadow:inset 0 0 0 1px #f1d68d,2px 3px 0 #0b111e;background:#403d31}
#udStoryDialog button[aria-pressed=true]::after{content:'✓';position:absolute;right:5px;top:5px;background:#f1d68d;color:#172032;font-weight:900;width:21px;height:21px;display:grid;place-items:center;border:1px solid #fff2c9}
#udStoryDialog button:disabled{opacity:.45;cursor:default}
#udStoryDialog footer{display:flex;justify-content:space-between;gap:10px;align-items:center;margin-top:12px}
#udStoryDialog footer button:last-child{background:#e0c480;color:#182132;border:1px solid #f3deac;font-weight:800;min-width:105px;box-shadow:2px 3px 0 #080e1a}
#udStoryDialog .ud-story-error{color:#ffb4a4;font-size:.9em}#udStoryDialog .ud-story-error:empty{display:none}
#udStoryReset{position:fixed;left:10px;bottom:10px;z-index:10;font-size:12px;padding:7px 10px;background:#21293b;border:1px solid #777d99;color:white;border-radius:2px}
#udStoryDialog .ud-story-count{font-size:13px;color:#e0c480;font-variant-numeric:tabular-nums;text-align:right}
@media(max-height:440px){#udStoryDialog{padding:10px}#udStoryDialog .ud-story-head{grid-template-columns:54px minmax(0,1fr);margin-bottom:8px}#udStoryDialog .ud-story-grid{max-height:36dvh}#udStoryDialog .ud-story-grid .ud-sprite-preview{max-height:58px}#udStoryDialog footer{margin-top:8px}}
`;document.head.append(style);
 dialog.addEventListener('cancel',e=>e.preventDefault());
 const cat=await fetch('/api/catalog',{cache:'no-store'}).then(r=>r.json()).catch(()=>({}));
 const entities=cat.catalog?.entities||{},gifs=new Set(cat.idleGifs||[]),rev=cat.revision||'';
 const name=id=>entities[id]?.name||id;
 function sprite(id){const box=document.createElement('span');box.className='ud-sprite-preview';box.dataset.view='front';const sid=entities[id]?.definition?.spriteId;const add=(url,cls)=>{const img=document.createElement('img');img.alt='';img.className=cls;img.src=url;box.append(img);return img;};if(sid)add('/api/sprites/'+encodeURIComponent(sid)+'?revision='+encodeURIComponent(rev),'battle-sprite-sheet');if(gifs.has(id+'/front')){const img=add('/api/idle-gifs/'+encodeURIComponent(id)+'/front?revision='+encodeURIComponent(rev),'ud-idle-gif');img.onload=()=>box.classList.add('ud-idle-ready');img.onerror=()=>img.remove();if(img.complete&&img.naturalWidth)box.classList.add('ud-idle-ready');}return box;}
 const element=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt)n.textContent=txt;if(cls)n.className=cls;return n;};
 const reset=element('button','Reiniciar progreso de prueba');reset.id='udStoryReset';reset.onclick=async()=>{if(!confirm('¿Reiniciar la introducción de esta sesión de prueba?'))return;try{await api('reset',{});location.reload();}catch(e){alert(e.message);}};document.body.append(reset);
 let data;
 async function render(){
  if(data.progression.story.completed&&data.acknowledged){if(dialog.open)dialog.close();return;}
  if(data.progression.story.phase==='battle'&&data.practice?.status==='playing'){location.replace('/practice.html?story=1');return;}
  let index=0;const selected=new Set(),{lines,speaker,action}=data.presentation,phase=data.progression.story.phase,options=data.progression.story.choices;
  if(!dialog.open)dialog.showModal();
  function draw(){dialog.replaceChildren();const line=lines[index]||'',who=typeof line==='object'?line.speaker:speaker,txt=typeof line==='object'?line.text:line;
   const header=element('div','','ud-story-head'),copy=element('div'),title=element('h2',name(who));title.id='udStorySpeaker';copy.append(title,element('p',txt));header.append(sprite(who),copy);dialog.append(header);
   const last=index>=lines.length-1;const error=element('p','','ud-story-error');const footer=element('footer');const next=element('button',last?action:'Continuar');next.type='button';
   if(last&&options.count){const count=element('div',`${selected.size} / ${options.count}`,'ud-story-count'),grid=element('div','','ud-story-grid');for(const id of options.ids){const b=element('button');b.type='button';b.setAttribute('aria-pressed',String(selected.has(id)));b.append(sprite(id),element('strong',name(id)));b.disabled=!entities[id];b.dataset.rewardId=id;b.onclick=()=>{if(selected.has(id))selected.delete(id);else if(selected.size<options.count)selected.add(id);else if(options.count===1){selected.clear();selected.add(id);}for(const card of grid.querySelectorAll('[data-reward-id]'))card.setAttribute('aria-pressed',String(selected.has(card.dataset.rewardId)));count.textContent=`${selected.size} / ${options.count}`;next.disabled=selected.size!==options.count;};grid.append(b);}dialog.append(count,grid);next.disabled=selected.size!==options.count;}
   next.onclick=async()=>{if(!last){index++;draw();return;}next.disabled=true;try{if(phase==='battle'){await api('start',{});location.assign('/practice.html?story=1&new=1');return;}if(phase==='complete'){data=await api('acknowledge',{});dialog.close();return;}data=await api('choose',{phase,ids:[...selected]});await render();}catch(e){error.textContent=e.message;next.disabled=false;}};
   const restart=element('button','Reiniciar prueba');restart.type='button';restart.onclick=()=>reset.click();footer.append(restart,next);dialog.append(error,footer);window.UDSprites?.mount(dialog);
  }draw();
 }
 try{data=await api('read');await render();}catch(e){dialog.replaceChildren(element('h2','Introducción'),element('p',e.message));const retry=element('button','Reintentar');retry.onclick=()=>location.reload();dialog.append(retry);if(!dialog.open)dialog.showModal();}
})();
