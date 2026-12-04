/* Preview-only narrative, one authoritative Durable Object per developer session.
 * The browser never supplies a team, victory, reward balance or enemy modifier. */
import {newProgression,storyBattle,storyVictory,chooseStoryReward,STORY_INTRO,GODS,ELEMENTALS,STARTER_ITEMS,STARTER_FREE_ITEM,invoke,recordProgressMatch,recordTeamCreated,validateProgressTeam,setLastTeam,claimMission} from './beta-progression.js';
import {publicProgression} from './beta-progression-store.js';
import {createPractice,advancePractice,publicPractice} from './practice-session.js';
const KEY='beta-story-preview-v1';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}});
export const REQUIRED_CHARACTERS=[...GODS,'ajolote','marmota','don-quijote',...ELEMENTALS];
export function missingStoryContent(catalog){return [...REQUIRED_CHARACTERS.filter(id=>!catalog?.entities?.[id]),...[...STARTER_ITEMS,STARTER_FREE_ITEM].filter(id=>!catalog?.items?.[id])];}
export function storyPresentation(state){
 const guide=state.guide||'zeus';const speaker=guide;
 if(state.story.phase==='battle'){
  const lines={1:STORY_INTRO,2:['Aún quedan fuerzas elementales. Nos ayudarán otros seres.'],3:['Quedan fuerzas extrañas sueltas por ahí. Las que quedan son aún más poderosas.'],4:['Lo estás haciendo muy bien, maestro. Solo faltan unos cuantos. Esta vez lucharemos de dos en dos.'],5:['He descubierto una forma de usar la imaginación de las personas para combatir. He llamado a un personaje de algo que los mortales llaman libro: Don Quijote. ¡Vamos a acabar con las fuerzas restantes!']};
  return {speaker,lines:lines[state.story.stage]||[],action:'Combatir'};
 }
 const lines={god:[{speaker:'hades',text:'Está claro que fui el mejor.'},{speaker:'poseidon',text:'Sin mi poder no lo habríamos conseguido.'},{speaker:'zeus',text:'¡Que el maestro decida quién fue el mejor! Elegí a uno de nosotros para tu equipo.'}],elemental1:['Aún quedan fuerzas elementales. Al derrotarlas obtuvimos la fuerza suficiente para atrapar a una. Elegí un elemental.'],animal:['Me gustaron los dos animalitos que nos acompañaron, pero solo podemos quedarnos con uno.'],elemental3:['Encontré una forma de atrapar estas fuerzas. Quedate con la manzana y el escudo, y elegí uno de los elementales que derrotamos.'],elemental4:['Fue una batalla dura, pero el poder del Olimpo nos ayudó. Puedo capturar a uno de estos dos elementales, pero no a los dos.'],elementals5:['Ese elemental era de tipo Divinidad porque había derrotado a muchos dioses. Al vencerlo, he reunido poder suficiente para entregarte dos elementales más.','Todos tienen la misma fuerza: provienen de la misma energía cósmica. Solo cambia su tipo. Elegí dos.'],complete:['Ya tenés ocho personajes. Usá el Constructor de equipos para guardarlos o elegí un equipo antes de combatir.','Podés jugar partidas rápidas o normales en Singles o Doubles.','La masa cósmica es la fuente de nuestras invocaciones: ganás 5 en una partida rápida y 10 en una normal. Invocar un personaje cuesta 50; un consumible, 150. Tu primera invocación de consumible es gratis.','Completá misiones diarias, semanales, mensuales y especiales para conseguir más masa cósmica.']};
 return {speaker,lines:lines[state.story.phase]||[],action:state.story.completed?'Continuar':'Confirmar'};
}
const fresh=()=>({progress:{...newProgression(),mass:100000},practice:null,acknowledged:false,epoch:crypto.randomUUID(),previewGrantV2:true,receipts:{},teams:[]});
const view=(record)=>({progression:publicProgression(record.progress),presentation:storyPresentation(record.progress),practice:record.practice?publicPractice(record.practice):null,acknowledged:!!record.acknowledged,epoch:record.epoch,teams:record.teams||[]});
export async function handleStoryDO(room,request,readLimitedJson){
 try{
  let record=await room.storage.get(KEY)||fresh();
  if(!record.epoch){record.epoch=crypto.randomUUID();record.receipts={};record.teams=[];}
  record.receipts ||= {};record.teams ||= [];
  if(!record.previewGrantV2){record.progress.mass=Math.max(100000,record.progress.mass);const monthly=record.progress.missions?.monthly;if(monthly&&!monthly.awarded.includes('characters'))monthly.counts.characters=0;record.previewGrantV2=true;}
  const migrate=t=>t?.format==='quick'?{...t,ids:t.ids.slice(0,4),items:[...t.items.slice(0,3),...Array(Math.max(0,3-t.items.length)).fill(null)]}:t;
  record.teams=record.teams.map(migrate);if(record.progress.lastTeams?.quick){const t=migrate(record.progress.lastTeams.quick);record.progress.lastTeams.quick=t.items.every(Boolean)?t:null;}

  const path=new URL(request.url).pathname;
  if(request.method==='GET'&&path==='/beta-story/read'){await room.storage.put(KEY,record);return json({ok:true,...view(record)});}
  if(request.method!=='POST')return json({error:'Método inválido.'},405);
  const body=await readLimitedJson(request,8192);
  let result=null;
  if(path==='/beta-story/reset'){record=fresh();}
  else if(path==='/beta-story/invoke'){
   if(!record.progress.story.completed||!record.acknowledged)throw Error('Terminá la introducción.');
   if(!/^[a-f0-9-]{36}$/.test(body.eventId||''))throw Error('Operación inválida.');
   const key='invoke:'+body.eventId,existing=record.receipts[key];
   if(existing){if(existing.kind!==body.kind)throw Error('Operación ya utilizada.');result=existing;}
   else{const snap=await room.getSnapshot();const r=invoke(record.progress,body.kind,snap.catalog,()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296);record.progress=r.state;result={id:r.id,kind:body.kind,cost:r.cost};record.receipts[key]=result;}
  }else if(path==='/beta-story/claim'){
   if(!record.progress.story.completed||!record.acknowledged)throw Error('Terminá la introducción.');record.progress=claimMission(record.progress,body.period,body.id);
  }else if(path==='/beta-story/save-teams'){
   if(!record.progress.story.completed||!record.acknowledged)throw Error('Terminá la introducción.');
   if(!Array.isArray(body.teams)||body.teams.length>8)throw Error('Lista de equipos inválida.');
   const names=new Set();let quick=0,normal=0;
   const snap=await room.getSnapshot();
   const teams=body.teams.map(t=>{const name=String(t?.name||'').trim(),format=t?.format==='quick'?'quick':'normal';if(!name||name.length>40||names.has(name.toLowerCase()))throw Error('Nombre de equipo inválido.');names.add(name.toLowerCase());if(format==='quick'?++quick>3:++normal>5)throw Error('Límite de equipos alcanzado.');const valid=validateProgressTeam(record.progress,t,format,{complete:false});if(valid.ids.some(id=>id&&!snap.catalog.entities?.[id])||valid.items.some(id=>id&&!snap.catalog.items?.[id]))throw Error('Contenido no publicado.');return {name,...valid};});
   if(teams.some(t=>!record.teams.some(old=>old.name===t.name)&&t.ids.some(Boolean)))record.progress=recordTeamCreated(record.progress);
   record.teams=teams;
  }else if(path==='/beta-story/internal-prepare'){
   if(!record.progress.story.completed||!record.acknowledged)throw Error('Terminá la introducción.');
   if(body.team){const valid=validateProgressTeam(record.progress,body.team,body.format);record.progress=setLastTeam(record.progress,valid,body.format);}
   await room.storage.put(KEY,record);return json({ok:true,epoch:record.epoch,progression:publicProgression(record.progress)});
  }else if(path==='/beta-story/internal-match'){
   // Only called by authoritative match Durable Objects; never exposed by the Worker router.
   if(body.epoch!==record.epoch||!record.progress.story.completed||!record.acknowledged)return json({ok:true,ignored:true});
   if(!/^[a-zA-Z0-9:_-]{1,160}$/.test(body.eventId||''))throw Error('Operación inválida.');
   const key='match:'+body.eventId;if(!record.receipts[key]){const before=record.progress.mass;record.progress=recordProgressMatch(record.progress,body.entry);record.receipts[key]={credited:true,earnedMass:record.progress.mass-before};}result=record.receipts[key];
  }
  else if(path==='/beta-story/acknowledge'){
   if(!record.progress.story.completed)throw Error('La introducción no ha terminado.');record.acknowledged=true;
  }else if(path==='/beta-story/start'){
   const spec=storyBattle(record.progress);
   if(!record.practice||record.practice.story?.stage!==spec.stage||record.practice.status!=='playing'){
    const snap=await room.getSnapshot();const required=[...new Set([...spec.team,...spec.waves.flatMap(w=>w.ids),...(spec.stage===5?GODS:[])])];const missing=[...required.filter(id=>!snap.catalog.entities?.[id]||!(snap.catalog.entities[id].definition?.hp>0)),...spec.items.filter(id=>!snap.catalog.items?.[id])];
    if(missing.length)throw Error('Falta publicar contenido de la introducción: '+missing.join(', '));
    const {team,waves,mode,items}=spec;
    record.practice=createPractice({catalog:snap.catalog,chart:snap.chart,revision:snap.revision,mode,difficulty:spec.stage===5?'advanced':'easy',leftTeam:team,rightTeam:waves[0].ids,leftItems:items,rightItems:[],story:{...spec,guide:record.progress.guide}});
   }
  }else if(path==='/beta-story/action'){
   const p=record.practice;
   if(!p||p.status!=='playing'||record.progress.story.phase!=='battle')throw Error('No hay combate en curso.');
   if(body.round!==p.round||body.phase!==p.phase)throw Error('La ronda ya cambió. Volvé a cargar el combate.');
   if(!['turn','replacement'].includes(body.operation))throw Error('Acción inválida.');
   const snap=await room.getSnapshot(p.revision);
   advancePractice(p,body.operation,body,{catalog:snap.catalog,chart:snap.chart});
   if(p.status==='finished'){
    if(p.outcome!=='victory')throw Error('Resultado narrativo inválido.');
    record.progress=storyVictory(record.progress,p.story.stage);
   }
  }else if(path==='/beta-story/choose'){
   if(record.progress.story.phase!==body.phase)throw Error('La selección ya cambió.');
   const snap=await room.getSnapshot();
   if(!Array.isArray(body.ids)||body.ids.some(id=>!snap.catalog.entities?.[id]))throw Error('Personaje no publicado.');
   record.progress=chooseStoryReward(record.progress,body.ids);
   record.practice=null;
  }else return json({error:'No disponible.'},404);
  // Progress and current battle committed together under Room's serialized lock.
  await room.storage.put(KEY,record);
  return json({ok:true,...view(record),...(result?{result}:{})});
 }catch(e){return json({error:String(e.message||e)},e.status||400);}
}
export async function clearStoryPreview(room){await room.storage.delete(KEY);}
