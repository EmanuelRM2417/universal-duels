/* Alpha 1.0 — equipo visual de sala; no modifica el editor de equipos guardados. */
(()=>{'use strict';
 const mount=document.getElementById('udRoomTeamMount');if(!mount||!window.UDTeamChooser)return;
 function saved(){return typeof udSavedTeams==='function'?udSavedTeams().filter(t=>t?.format!=='quick'):[];}
 const chooser=UDTeamChooser.create({mount:'udRoomTeamMount',catalog:()=>catalog,revision:()=>revision,loadTeams:()=>saved(),doneLabel:'Listo',onDone:async draft=>{
  if(!room)throw Error('No hay una sala activa.');
  if(room.teamMode==='random')throw Error('El modo aleatorio está activo.');
  team=[...draft.ids];udChooseSavedItems([...draft.items]);
  localStorage.setItem('ud-alpha-team',JSON.stringify(team));
  localStorage.setItem('ud-alpha-selected-items',JSON.stringify(draft.items));
  if(!send({type:'team',team:[...team],items:[...udSelectedItems]}))throw Error('No hay conexión con la sala.');
  teamSaved=true;renderTeam();
  send({type:'ready',ready:true});
 }});
 window.UDOnlineChooser=chooser;
 function sync(){const selectedName=localStorage.getItem(udSelectedKey)||'';const t=saved().find(x=>x.name===selectedName&&udIsTeamComplete(x));if(t){chooser.setData(t);}else{
  const stored=Array.isArray(team)?team:[];
  const ids=Array.from({length:8},(_,i)=>stored[i]||null),items=Array.from({length:3},(_,i)=>udSelectedItems?.[i]||null);
  chooser.setData({ids,items});
 }}
 window.udSyncRoomTeamChooser=sync;
 sync();
 const originalRenderRoom=window.renderRoom;
 if(typeof originalRenderRoom==='function')window.renderRoom=function(...args){const out=originalRenderRoom(...args);chooser.setDisabled(room?.teamMode==='random'||room?.battleStatus==='playing');return out;};
})();
