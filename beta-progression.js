/* Beta 0.1 — deterministic progression domain. The caller must supply trusted
 * server-generated match/collection events and commit them atomically. This
 * module never trusts a browser's claimed match result or balances. */
const idRe=/^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const int=x=>Number.isSafeInteger(x)&&x>=0?x:0;
const unique=xs=>[...new Set(xs)];
const element=x=>'elemental-de-'+x;
export const GODS=Object.freeze(['hades','zeus','poseidon']);
export const ELEMENTALS=Object.freeze(['agua','fuego','rayo','roca','planta','viento','hielo','dragon','mente','metal','guerra','encanto','veneno','espectro','luz','oscuridad','valor','agilidad','tecnologia','divinidad'].map(element));
export const TEAM_FORMATS=Object.freeze({quick:Object.freeze({characters:4,items:3,limit:3,mass:5}),normal:Object.freeze({characters:8,items:3,limit:5,mass:10})});
export const INVOCATION_COSTS=Object.freeze({characters:50,items:150});
export const STARTER_ITEMS=Object.freeze(['manzana','escudo']);
export const STARTER_FREE_ITEM='pistola-laser';
const e=(types)=>types.map(element);
export const STORY=Object.freeze([
 {stage:1,mode:'singles',team:['zeus','poseidon','hades'],items:[],waves:[{ids:e(['agua','fuego','rayo']),hp:.5,damage:.5}],forcedSwitches:[{after:'elemental-de-agua',to:'poseidon'},{after:'elemental-de-fuego',to:'hades'}],lessons:['ataques','escenarios']},
 {stage:2,mode:'singles',temporary:['ajolote','marmota'],items:[],waves:[{ids:e(['roca','planta','viento','hielo']),hp:.5,damage:.5}],lessons:['estados','estadisticas','afinidades']},
 {stage:3,mode:'singles',items:STARTER_ITEMS,waves:[{ids:e(['dragon','mente','metal','guerra']),hp:.75,damage:.75}],lessons:['consumibles']},
 {stage:4,mode:'doubles',items:STARTER_ITEMS,waves:[{ids:e(['encanto','veneno','espectro']),hp:.75,damage:.75},{ids:e(['luz','oscuridad']),hp:3,damage:1.25,blessing:{heal:true,stages:5,forceGuide:true}}],lessons:['doubles']},
 {stage:5,mode:'doubles',items:STARTER_ITEMS,waves:[{ids:e(['valor','agilidad','tecnologia']),activeCount:3,hp:1,damage:1},{ids:e(['divinidad']),activeCount:1,hp:10,damage:1.5,boss:true,blessing:{heal:true,reviveGuide:true,stages:3,gods:GODS,activeCount:3,lockVoluntarySwitch:true}}],lessons:['boss']}
].map(Object.freeze));
export const STORY_INTRO=Object.freeze(['Hola, maestro.','Ocupamos tu ayuda. Unas fuerzas extrañas están atacando nuestro mundo y este ha empezado a colapsar. Mis hermanos y yo te ayudaremos, ¡Vamos!']);
const M=(id,label,target,reward)=>Object.freeze({id,label,target,reward});
export const MISSIONS=Object.freeze({
 daily:Object.freeze([M('played','Jugá 3 partidas',3,5)]),
 weekly:Object.freeze([M('wins','Ganá 5 partidas',5,10),M('damage','Infligí 10 000 de daño',10000,10),M('itemsUsed','Usá 20 consumibles',20,10)]),
 monthly:Object.freeze([M('wins','Ganá 25 partidas',25,15),M('damage','Infligí 200 000 de daño',200000,15),M('characters','Invocá 3 veces',3,15),M('itemsUsed','Usá 100 consumibles',100,15),M('defeated','Derrotá 500 personajes rivales',500,15)]),
 special:Object.freeze([M('formats','Juega una partida en singles y otra en doubles',2,10),M('private','Jugá una partida privada con un amigo',1,10),M('team','Creá un equipo',1,10),M('invokeCharacter','Invocá un personaje',1,10),M('invokeItem','Invocá un consumible',1,10),M('newcomer','Completa 5 misiones de nuevo ingreso',5,0)])
});
export function periodKeys(now=Date.now()){
 if(!Number.isFinite(now))throw Error('Fecha inválida.');
 const local=new Date(now-6*3600000),iso=local.toISOString().slice(0,10);
 const monday=new Date(Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate()-(local.getUTCDay()+6)%7));
 return {daily:iso,weekly:monday.toISOString().slice(0,10),monthly:iso.slice(0,7)};
}
const blankPeriod=key=>({key,counts:{},awarded:[]});
export function newProgression(now=Date.now()){
 const keys=periodKeys(now);
 return {version:1,mass:0,characters:[],items:[],guide:null,story:{stage:1,phase:'battle',completed:false},free:{starterItem:true,characters:0,items:0},missions:{daily:blankPeriod(keys.daily),weekly:blankPeriod(keys.weekly),monthly:blankPeriod(keys.monthly),special:{counts:{},awarded:[],formats:[],bonus:false}},lastTeams:{quick:null,normal:null}};
}
function rollover(s,now){const keys=periodKeys(now);for(const k of ['daily','weekly','monthly'])if(s.missions[k].key!==keys[k])s.missions[k]=blankPeriod(keys[k]);}
function plus(bucket,id,amount){bucket.counts[id]=Math.min(Number.MAX_SAFE_INTEGER,int(bucket.counts[id])+int(amount));}
function addMass(s,amount){const result=s.mass+amount;if(!Number.isSafeInteger(result)||result<0)throw Error('Saldo inválido.');s.mass=result;}
function award(s){
 const special=s.missions.special;special.formats=[...new Set((special.formats||[]).map(k=>k.split(':').pop()).filter(k=>['singles','doubles'].includes(k)))];special.counts.formats=special.formats.length;
 special.counts.newcomer=MISSIONS.special.filter(m=>m.id!=='newcomer'&&int(special.counts[m.id])>=m.target).length;
 // Preserve rewards paid by previous preview versions.
 if(special.bonus&&!special.awarded.includes('newcomer'))special.awarded.push('newcomer');
}
export function claimMission(state,period,id,now=Date.now()){
 const s=structuredClone(state);rollover(s,now);award(s);
 const m=MISSIONS[period]?.find(x=>x.id===id),b=s.missions[period];
 if(!m||!b||int(b.counts[id])<m.target)throw Error('Misión no completada.');
 if(b.awarded.includes(id))return s;
 b.awarded.push(id);addMass(s,m.reward);
 if(id==='newcomer'&&period==='special'){s.free.characters++;s.free.items++;b.bonus=true;}
 return s;
}
export function missionView(state,now=Date.now()){
 const s=structuredClone(state);rollover(s,now);award(s);
 return Object.fromEntries(Object.entries(MISSIONS).map(([k,defs])=>[k,defs.map(m=>({...m,count:Math.min(m.target,int(s.missions[k].counts[m.id])),completed:int(s.missions[k].counts[m.id])>=m.target,claimed:s.missions[k].awarded.includes(m.id)}))]));
}
function grant(s,kind,ids,now){
 for(const id of ids){if(typeof id!=='string'||!idRe.test(id))throw Error('Identificador inválido.');if(s[kind].includes(id))throw Error('Ya desbloqueado: '+id);s[kind].push(id);}
}
export function storyBattle(state){
 if(state.story.completed||state.story.phase!=='battle')throw Error('No hay combate de introducción pendiente.');
 const step=STORY[state.story.stage-1];
 return structuredClone({...step,team:step.team||unique([...state.characters,...(step.temporary||[])])});
}
// Only invoke after the battle authority has independently confirmed the victory.
export function storyVictory(state,stage){
 if(state.story.completed||state.story.phase!=='battle'||stage!==state.story.stage)throw Error('Victoria de introducción inválida.');
 const s=structuredClone(state);s.story.phase=stage===1?'god':stage===2?'animal':stage===3?'elemental3':stage===4?'elemental4':'elementals5';return s;
}
export function storyChoices(s){
 const phase=s.story.phase;
 const ids=phase==='god'?GODS:phase==='elemental1'?STORY[0].waves[0].ids:phase==='animal'?['ajolote','marmota']:phase==='elemental3'?STORY[2].waves[0].ids:phase==='elemental4'?STORY[3].waves[1].ids:phase==='elementals5'?ELEMENTALS.filter(id=>!s.characters.includes(id)):[];
 return {ids:[...ids],count:phase==='elementals5'?2:ids.length?1:0};
}
export function chooseStoryReward(state,chosen,now=Date.now()){
 const s=structuredClone(state),options=storyChoices(s);
 if(!Array.isArray(chosen)||!options.count||chosen.length!==options.count||unique(chosen).length!==chosen.length||chosen.some(id=>!options.ids.includes(id)))throw Error('Selección inválida.');
 rollover(s,now);grant(s,'characters',chosen,now);
 switch(s.story.phase){
 case 'god':s.guide=chosen[0];s.story.phase='elemental1';break;
 case 'elemental1':s.story={stage:2,phase:'battle',completed:false};break;
 case 'animal':s.story={stage:3,phase:'battle',completed:false};break;
 case 'elemental3':grant(s,'items',STARTER_ITEMS,now);s.story={stage:4,phase:'battle',completed:false};break;
 case 'elemental4':grant(s,'characters',['don-quijote'],now);s.story={stage:5,phase:'battle',completed:false};break;
 case 'elementals5':s.story={stage:5,phase:'complete',completed:true};break;
 default:throw Error('Fase no reconocida.');
 }
 award(s);return s;
}
// Completed, non-abandoned matches only; call from authoritative result handler.
// The introductory combats are intentionally excluded from repeatable missions.
// Whether they should award cosmic mass is a separate balance decision.
export function recordProgressMatch(state,entry,now=Date.now()){
 if(!state.story.completed)throw Error('La introducción no ha terminado.');
 if(!['casual','practice','private'].includes(entry.kind)||!['quick','normal'].includes(entry.format)||!['singles','doubles'].includes(entry.mode)||!['win','loss','draw'].includes(entry.outcome))throw Error('Resultado inválido.');
 const s=structuredClone(state);rollover(s,now);addMass(s,TEAM_FORMATS[entry.format].mass);
 const {daily,weekly,monthly,special}=s.missions;
 plus(daily,'played',1);for(const b of [weekly,monthly]){plus(b,'wins',entry.outcome==='win'?1:0);plus(b,'damage',int(entry.damage));plus(b,'itemsUsed',int(entry.itemsUsed));}
 plus(monthly,'defeated',int(entry.defeated));
 if(entry.kind==='casual'||entry.kind==='practice'){special.formats=[...new Set(special.formats.map(k=>k.split(':').pop()))];const key=entry.mode;if(!special.formats.includes(key))special.formats.push(key);special.counts.formats=special.formats.length;}
 if(entry.kind==='private'&&entry.humanOpponent===true)plus(special,'private',1);
 award(s);return s;
}
export function recordTeamCreated(state,now=Date.now()){
 if(!state.story.completed)throw Error('La introducción no ha terminado.');
 const s=structuredClone(state);rollover(s,now);plus(s.missions.special,'team',1);award(s);return s;
}
export function validateProgressTeam(state,team,format,{complete=true}={}){
 const f=TEAM_FORMATS[format];if(!f)throw Error('Formato inválido.');
 const ids=team?.ids,items=team?.items;
 for(const [a,allowed,size] of [[ids,state.characters,f.characters],[items,state.items,f.items]]){
  if(!Array.isArray(a)||a.length>size||(complete&&a.length!==size)||a.some(id=>id===null?complete:typeof id!=='string'||!allowed.includes(id))||unique(a.filter(Boolean)).length!==a.filter(Boolean).length)throw Error('Equipo inválido o contiene contenido no desbloqueado.');
 }
 return {ids:[...ids],items:[...items],format};
}
export function setLastTeam(state,team,format){const s=structuredClone(state);s.lastTeams[format]=validateProgressTeam(s,team,format);return s;}
// Catalog contains server-approved published IDs. No duplicates; no charge on exhaustion.
export function invoke(state,kind,catalog,random,now=Date.now()){
 if(!state.story.completed)throw Error('La introducción no ha terminado.');
 if(!Object.hasOwn(INVOCATION_COSTS,kind)||typeof random!=='function')throw Error('Invocación inválida.');
 const s=structuredClone(state);rollover(s,now);const pool=Object.keys(catalog[kind==='characters'?'entities':'items']||{}).filter(id=>idRe.test(id)&&!s[kind].includes(id)).sort();
 if(!pool.length)throw Error('No hay contenido nuevo disponible.');
 let id,cost=0;
 if(kind==='items'&&s.free.starterItem){if(!pool.includes(STARTER_FREE_ITEM))throw Error('El consumible inicial no está publicado.');id=STARTER_FREE_ITEM;s.free.starterItem=false;}
 else{
  if(s.free[kind]>0)s.free[kind]--;else{cost=INVOCATION_COSTS[kind];if(s.mass<cost)throw Error('Masa cósmica insuficiente.');addMass(s,-cost);}
  const r=random();if(!Number.isFinite(r)||r<0||r>=1)throw Error('Aleatoriedad inválida.');id=pool[Math.floor(r*pool.length)];
 }
 grant(s,kind,[id],now);plus(s.missions.monthly,'characters',1);plus(s.missions.special,kind==='characters'?'invokeCharacter':'invokeItem',1);award(s);return {state:s,id,cost};
}
