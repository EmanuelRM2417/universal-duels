/* Temporary private preview; access is checked on the Worker, not here. */
(()=>{
 const logo=document.getElementById('udProfileOpen');if(!logo)return;
 let count=0,last=0,busy=false;
 const api=async(path,body)=>{const r=await fetch('/api/dev-preview/'+path,{credentials:'same-origin',cache:'no-store',...(body===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})});const data=await r.json();if(!r.ok)throw Error(data.error||'No disponible.');return data;};
 // The public account UI disables the logo. Re-enable it solely as a hidden trigger.
 const enable=()=>{if(window.udLimitedAccess&&logo.disabled)logo.disabled=false;};
 new MutationObserver(enable).observe(logo,{attributes:true,attributeFilter:['disabled']});enable();
 logo.addEventListener('click',async()=>{
  if(!window.udLimitedAccess||busy)return;const now=Date.now();if(now-last>1800)count=0;last=now;if(++count<7)return;count=0;busy=true;
  try{const state=await api('status');if(state.active){if(confirm('¿Salir de la preview privada?')){await api('exit',{});location.reload();}return;}
   const password=prompt('Código de acceso');if(password===null)return;await api('enter',{password});location.reload();
  }catch(e){alert(e.message);}finally{busy=false;}
 });
 api('status').then(({active})=>{if(!active)return;const notice=document.getElementById('udLimitedNotice');if(notice)notice.textContent='Beta 0.1 · Preview privada';document.title='Universal Duels — Beta 0.1 Preview';}).catch(()=>{});
})();
