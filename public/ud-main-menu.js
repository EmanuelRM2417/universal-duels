/* Alpha 1.0 — menú pixel art y fondos administrados desde el Editor. */
(()=>{'use strict';
 const stage=document.getElementById('home'),play=document.getElementById('udMenuPlay'),panel=document.getElementById('udPlayPanel');
 if(!stage||!play||!panel)return;
 play.addEventListener('click',()=>{const opening=panel.hidden;panel.hidden=!opening;play.setAttribute('aria-expanded',String(opening));if(opening){if(window.udLimitedAccess)document.getElementById('udLimitedPractice')?.focus();else document.getElementById('name')?.focus();}});
 const choices=document.getElementById('udLimitedModeChoices'),roomFields=document.getElementById('udPrivateRoomFields'),heading=document.getElementById('udModeHeading');
 window.udEnableLimitedModes=()=>{
   play.textContent='Modos de juego';heading.textContent='Modos de juego';choices.hidden=false;roomFields.hidden=true;
   document.getElementById('udHomePractice').hidden=true;document.getElementById('udLimitedNotice').hidden=false;
 };
 document.getElementById('udLimitedPractice')?.addEventListener('click',()=>window.udOpenEmbed?.('practice'));
 document.getElementById('udLimitedPrivate')?.addEventListener('click',()=>{roomFields.hidden=!roomFields.hidden;if(!roomFields.hidden)document.getElementById('name')?.focus();});
 if(window.udLimitedAccess)window.udEnableLimitedModes();
 // Published menu art remains optional: the original text is the fallback.
 fetch('/api/beta-assets',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(data=>{for(const [id,asset] of [['udLimitedPractice','practice'],['udLimitedPrivate','private']]){const button=document.getElementById(id),src=data?.assets?.[asset];if(button&&typeof src==='string'&&src.startsWith('/api/beta-assets/'+asset+'?')){const image=document.createElement('img');image.alt='';image.src=src;image.className='ud-beta-mode-icon';image.onerror=()=>image.remove();button.prepend(image);}}}).catch(()=>{});
 const backdrop=stage.querySelector('.ud-menu-backdrop');
 let lastSceneId='',running=0;
 function preload(url){return new Promise(resolve=>{const image=new Image();image.onload=()=>resolve(true);image.onerror=()=>resolve(false);image.src=url;});}
 async function rotateMenuScene(){
  const ticket=++running;
  try{
   const response=await fetch('/api/menu-scenes',{cache:'no-store'});
   if(!response.ok)throw Error('Fondos no disponibles');
   const payload=await response.json();let pool=Array.isArray(payload.scenes)?payload.scenes.filter(s=>s&&typeof s.url==='string'&&/^\/api\/menu-scenes\/[a-z0-9-]+\?v=/.test(s.url)):[];
   // No descargar toda la galería: cargar solamente el PNG que se mostrará.
   if(pool.length>1)pool=pool.filter(s=>s.id!==lastSceneId).concat(pool.filter(s=>s.id===lastSceneId));
   while(pool.length){
    const index=pool.length>1&&pool[0].id!==lastSceneId?Math.floor(Math.random()*(pool.length-(pool[pool.length-1].id===lastSceneId?1:0))):0;
    const [scene]=pool.splice(index,1);
    if(!await preload(scene.url))continue;
    if(ticket!==running)return;
    backdrop.style.backgroundImage=`linear-gradient(90deg,#090f20a8,transparent 38%,#080e1a66 78%,#080d18a8),url("${scene.url}")`;
    backdrop.dataset.scene=scene.id;lastSceneId=scene.id;
    return;
   }
   if(ticket===running){backdrop.style.removeProperty('background-image');delete backdrop.dataset.scene;lastSceneId='';}
  }catch(error){/* Sin conexión: conservar el fondo actual o el fallback pixel art CSS. */}
 }
 window.udRotateHomeScene=rotateMenuScene;
 rotateMenuScene();
})();

/* Personaje frontal destacado: una única imagen visible y elección integrada. */
(()=>{
 const profile=document.getElementById('udProfileOpen');profile?.addEventListener('click',()=>document.getElementById('udStatsOpen')?.click());
 const logout=document.getElementById('udAccountLogout'),bar=document.getElementById('udAccountBar'),stats=document.querySelector('#udStatsPanel .ud-tutorial-scroll>.row');
 if(logout&&bar&&stats){stats.append(logout);}
 const overlay=document.getElementById('udHomeCharacterOverlay'),frame=document.getElementById('udHomeCharacterFrame'),host=document.getElementById('udHomeCharacterSprite');
 if(!overlay||!frame||!host)return;
 const key='ud-alpha10-menu-hero';
 window.udRenderHomeHero=()=>{
  host.replaceChildren();const id=localStorage.getItem(key),entity=window.udGetMenuEntity?.(id),revision=window.udGetMenuRevision?.()||'';if(!entity)return;
  const sprite=entity.definition?.spriteId,gif=window.udGetMenuIdleGif?.(id)||'';
  if(sprite){const wrap=document.createElement('span');wrap.className='ud-sprite-preview';wrap.dataset.view='front';const img=document.createElement('img');img.className='battle-sprite-sheet';img.alt='';img.src='/api/sprites/'+encodeURIComponent(sprite)+'?revision='+encodeURIComponent(revision);wrap.append(img);host.append(wrap);window.UDSprites?.mount(host);}
  if(gif){const img=document.createElement('img');img.className='ud-idle-gif';img.alt='';img.onload=()=>{host.querySelector('.ud-sprite-preview')?.remove();};img.onerror=()=>img.remove();img.src=gif;host.append(img);}
 };
 document.getElementById('udHomeCharacterSelect')?.addEventListener('click',()=>{overlay.hidden=false;frame.src='/catalog.html?picker=character&slot=0';});
 document.getElementById('udHomeCharacterClose')?.addEventListener('click',()=>{overlay.hidden=true;frame.removeAttribute('src');});
 window.addEventListener('message',e=>{if(overlay.hidden||e.origin!==location.origin||e.source!==frame.contentWindow||e.data?.type!=='ud-team-picker-select'||e.data.category!=='entities')return;
  localStorage.setItem(key,String(e.data.id));overlay.hidden=true;frame.removeAttribute('src');window.udRenderHomeHero();});
 window.udRenderHomeHero();
})();
