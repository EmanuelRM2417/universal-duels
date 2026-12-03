/* Account-scoped durable storage. Only the Worker can send match and narrative
 * victory events here. Do not proxy arbitrary browser operations to this API. */
import {newProgression,missionView,storyBattle,storyChoices,storyVictory,chooseStoryReward,recordProgressMatch,recordTeamCreated,setLastTeam,invoke} from './beta-progression.js';
const STATE='beta01:progression:v1',RECEIPT='beta01:progression:receipt:';
const id=/^[a-zA-Z0-9:_-]{1,120}$/;
const random=()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296;
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'}});
export function publicProgression(state,now=Date.now()){
 return {mass:state.mass,characters:[...state.characters],items:[...state.items],guide:state.guide,story:{...state.story,choices:storyChoices(state)},free:{...state.free},missions:missionView(state,now),lastTeams:structuredClone(state.lastTeams)};
}
// A receipt is tied to the operation, never to an arbitrary browser-reported result.
export async function applyProgressionEvent(storage,event,{catalog={},now=Date.now(),rng=random}={}){
 if(!event||!id.test(event.eventId||''))throw Error('Identificador de operación inválido.');
 const type=event.type;if(!['storyVictory','storyChoice','match','teamCreated','lastTeam','invoke'].includes(type))throw Error('Operación inválida.');
 const key=RECEIPT+event.eventId;
 return storage.transaction(async tx=>{
  const existing=await tx.get(key);let state=await tx.get(STATE)||newProgression(now);
  if(existing){if(existing.type!==type)throw Error('Identificador ya utilizado.');return {state:publicProgression(state,now),result:existing.result,duplicate:true};}
  let result=null;
  if(type==='storyVictory')state=storyVictory(state,event.stage);
  else if(type==='storyChoice')state=chooseStoryReward(state,event.ids,now);
  else if(type==='match')state=recordProgressMatch(state,event.entry,now);
  else if(type==='teamCreated')state=recordTeamCreated(state,now);
  else if(type==='lastTeam')state=setLastTeam(state,event.team,event.format);
  else if(type==='invoke'){const r=invoke(state,event.kind,catalog,rng,now);state=r.state;result={id:r.id,cost:r.cost,kind:event.kind};}
  await tx.put(STATE,state);await tx.put(key,{type,result});
  return {state:publicProgression(state,now),result,duplicate:false};
 });
}
export async function handleProgressionDO(room,request,readLimitedJson){
 try{
  const url=new URL(request.url),now=Date.now();
  if(url.pathname==='/account-progression/read'&&request.method==='GET')return json({ok:true,progression:publicProgression(await room.storage.get(STATE)||newProgression(now),now)});
  if(url.pathname==='/account-progression/story-battle'&&request.method==='GET')return json({ok:true,battle:storyBattle(await room.storage.get(STATE)||newProgression(now))});
  if(url.pathname!=='/account-progression/event'||request.method!=='POST')return json({error:'Ruta no encontrada.'},404);
  const event=await readLimitedJson(request,4096),catalog=event.type==='invoke'?(await room.getSnapshot()).catalog:{};
  const result=await applyProgressionEvent(room.storage,event,{catalog,now});return json({ok:true,...result});
 }catch(e){return json({error:String(e.message||e)},e.status||400);}
}
