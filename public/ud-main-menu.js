/* Alpha 1.0 — menú pixel art y fondos administrados desde el Editor. */
(()=>{'use strict';
 const stage=document.getElementById('home'),play=document.getElementById('udMenuPlay'),panel=document.getElementById('udPlayPanel');
 if(!stage||!play||!panel)return;
 play.addEventListener('click',()=>{const opening=panel.hidden;panel.hidden=!opening;play.setAttribute('aria-expanded',String(opening));if(opening)document.getElementById('name')?.focus();});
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
