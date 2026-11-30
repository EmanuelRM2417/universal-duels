/* Barra simple para carga inicial y transiciones asíncronas. No simula un porcentaje exacto. */
(()=>{'use strict';
 const root=document.getElementById('udLoadingScreen'),bar=document.getElementById('udLoadingBar'),message=document.getElementById('udLoadingMessage');
 if(!root||!bar||!message)return;
 let sequence=0,finished=false,cleanup=null,guard=null;
 function clear(){if(cleanup){clearTimeout(cleanup);cleanup=null;}if(guard){clearTimeout(guard);guard=null;}}
 function begin(label='Cargando…'){
  ++sequence;clear();finished=false;message.textContent=label;root.hidden=false;bar.style.width='8%';
  const current=sequence;
  // No inventar porcentajes completados: la barra indica actividad hasta recibir la confirmación real.
  requestAnimationFrame(()=>{if(current===sequence&&!finished)bar.style.width='84%';});
  guard=setTimeout(()=>{if(current===sequence){finish();}},18000); // Failsafe: nunca dejar al usuario atrapado.
  return current;
 }
 function finish(){if(root.hidden||finished)return;const current=sequence;finished=true;clear();bar.style.width='100%';cleanup=setTimeout(()=>{if(current===sequence){root.hidden=true;bar.style.width='0';}},180);}
 function cancel(){finish();}
 window.UDLoadingScreen={begin,finish,cancel};
 // Carga inicial: el overlay está en el HTML antes del juego.
 // El DOM completo y los recursos locales se muestran al concluir la carga del documento.
 if(document.readyState==='complete')requestAnimationFrame(finish);
 else window.addEventListener('load',finish,{once:true});
 // Un recurso externo lento no debe impedir usar el sitio.
 setTimeout(()=>{if(!finished&&sequence===0)finish();},6500);
})();
