import assert from 'node:assert/strict';
import worker,{Room} from './worker.js';
import {REQUIRED_CHARACTERS} from './beta-story-runtime.js';
import {createPractice,advancePractice} from './practice-session.js';
import {STORY} from './beta-progression.js';
import {readFileSync} from 'node:fs';
const unit=id=>({id,name:id,definition:{types:['fuego'],hp:100,attack:100,defense:100,specialAttack:100,specialDefense:100,speed:id.startsWith('elemental-de-')?70:100,moveIds:['hit','guard','heal'],uniqueMoveId:'other',globalAbilityId:'none',uniqueAbilityId:'none'}});
const move=(id,power)=>({id,name:id,definition:{type:'neutral',category:power?'physical':'status',targeting:'single',power,accuracy:0,criticalChance:0,rules:[]}});
const catalog={entities:Object.fromEntries(REQUIRED_CHARACTERS.map(id=>[id,unit(id)])),moves:{hit:move('hit',90),guard:move('guard',0),heal:move('heal',0),other:move('other',50)},abilities:{none:{id:'none',name:'None',definition:{rules:[]}}},items:Object.fromEntries(['manzana','escudo','pistola-laser'].map(id=>[id,{id,name:id,definition:{rules:[]}}]))};
const snap={revision:'test-story',catalog,chart:{}};
const objects=new Map(),stores=new Map();
const env={UD_LIMITED_ACCESS:'true',PUBLIC_CONTENT:{get:async()=>snap},ASSETS:{fetch:async r=>new Response(new URL(r.url).pathname)}};
env.ROOMS={idFromName:n=>n,get:n=>{if(!objects.has(n)){const map=new Map();stores.set(n,map);const storage={get:async k=>structuredClone(map.get(k)),put:async(k,v)=>map.set(k,structuredClone(v)),delete:async k=>map.delete(k),setAlarm:async()=>{}};objects.set(n,new Room({storage},env));}return{fetch:(u,o)=>objects.get(n).fetch(u instanceof Request?u:new Request(u,o))};}};
const origin='https://universalduels.com';
async function createPreview(){const token=Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('hex');const key=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token))).toString('hex');const name='beta-preview-session:'+key;await env.ROOMS.get(name).fetch('https://room.internal/preview/create',{method:'POST',body:'{}'});return{cookie:'__Host-ud_preview='+token,name};}
const {cookie,name}=await createPreview();const other=await createPreview();
function req(path,body,ck=cookie,originHeader=origin){return worker.fetch(new Request(origin+path,{headers:{Cookie:ck,Origin:originHeader,'Content-Type':'application/json'},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})}),env);}
async function api(path,body){const res=await req('/api/beta-story/'+path,body),data=await res.json();assert.equal(res.status,200,JSON.stringify(data));return data;}
assert.equal((await req('/api/beta-story/read',undefined,'')).status,404);
assert.equal((await req('/api/beta-story/reset',{},cookie,'https://external.test')).status,403);
assert.equal((await req('/beta-story-menu.js',undefined,'')).status,404);
assert.equal((await req('/beta-story-menu.js')).status,200);
let v=await api('read');assert.deepEqual(v.progression.characters,[]);assert.equal(v.progression.mass,100000);assert.equal(v.progression.story.stage,1);assert.equal(v.presentation.lines[0],'Hola, maestro.');
assert.equal((await req('/api/beta-story/choose',{phase:'god',ids:['zeus']})).status,400);
const rewards={god:['zeus'],elemental1:['elemental-de-agua'],animal:['ajolote'],elemental3:['elemental-de-metal'],elemental4:['elemental-de-luz'],elementals5:['elemental-de-fuego','elemental-de-divinidad']};
let phases=new Set(),summonsSeen=false;let forced=[],bossSeen=false,blessSeen=false,tripleEnemy=false,finishSeen=false;
for(let stage=1;stage<=5;stage++){
 v=await api('start',{});assert.equal(v.practice.state.story.stage,stage);const first=structuredClone(v.practice);const resumed=await api('start',{});assert.deepEqual(resumed.practice,first);
 assert.equal(first.state.rightTeam[0].maxHp,stage<=2?50:stage<=4?75:100);
 if(stage===1){assert.deepEqual(first.state.leftTeam.map(a=>a.id),['zeus','poseidon','hades']);assert.deepEqual(first.state.items.left,[]);}
 if(stage===3)assert.deepEqual(first.state.items.left,['manzana','escudo']);
 if(stage===5){assert.equal(first.state.rightActive.length,3);assert.equal(first.state.leftActive.length,2);assert.ok(!first.state.leftTeam.some(a=>a.id==='hades'));tripleEnemy=true;}
 for(let i=0;i<100&&v.practice.status==='playing';i++){
  const p=v.practice,s=p.state;if(s.story.boss){phases.add(s.story.bossPhase);if(s.rightTeam.filter(a=>a.id==='elemental-de-divinidad').length===3){summonsSeen=true;assert.ok(s.rightTeam.filter(a=>a.id==='elemental-de-divinidad'&&a.teamIndex!==s.story.bossIndex).every(a=>a.maxHp===200));}const boss=s.rightTeam[s.story.bossIndex];if(boss&&s.story.bossPhase>=2)assert.equal(boss.stages.speed,10);if(boss&&s.story.bossPhase===4)assert.ok(Object.values(boss.stages).every(n=>n===10));}
  if(s.story.boss&&!bossSeen){bossSeen=true;assert.equal(s.rightActive.filter(a=>a.hp>0).length,1);assert.equal(s.rightActive[0].maxHp,1000);assert.equal(s.leftActive.length,3);assert.equal(s.story.lockSwitch,true);assert.deepEqual(s.usedItems.left,[]);assert.ok(s.leftActive.every(a=>a.stages.attack===3&&a.hp===a.maxHp));assert.equal((await req('/api/beta-story/action',{operation:'turn',round:p.round,phase:p.phase,order:{actions:[{slot:0,switch:1},{slot:1,move:'hit',target:{side:'right',slot:0}},{slot:2,move:'hit',target:{side:'right',slot:0}}]}})).status,400);}
  if(stage===4&&s.story.wave===1&&!blessSeen){blessSeen=true;assert.equal(s.rightActive[0].maxHp,300);assert.ok(s.leftActive.some(a=>a.id==='zeus'));assert.ok(s.leftActive.every(a=>a.hp===a.maxHp&&a.stages.attack===5));}
  let action;
  if(p.phase==='replacement'){
   const avail=s.leftTeam.filter(u=>u.hp>0&&!s.leftActiveIndexes.includes(u.teamIndex));const need=s.needsReplacement.left.slice(0,avail.length);
   if(s.story.requiredId){forced.push(s.story.requiredId);const bad=avail.find(a=>a.id!==s.story.requiredId);if(bad)assert.equal((await req('/api/beta-story/action',{operation:'replacement',round:p.round,phase:p.phase,choices:[{slot:need[0],teamIndex:bad.teamIndex}]})).status,400);avail.sort((a,b)=>(b.id===s.story.requiredId)-(a.id===s.story.requiredId));}
   action={operation:'replacement',choices:need.map((slot,j)=>({slot,teamIndex:avail[j].teamIndex}))};
  }else{
   const enemies=s.rightActive.filter(a=>a.hp>0);
   action={operation:'turn',order:{actions:s.leftActive.filter(a=>a.hp>0).map((a,j)=>({slot:a.activeSlot,move:'hit',target:{side:'right',slot:enemies[j%enemies.length].activeSlot}}))}};
  }
  v=await api('action',{...action,round:p.round,phase:p.phase});
  assert.notEqual(v.practice.outcome,'defeat');
 }
 assert.equal(v.practice.status,'finished','stage '+stage);assert.equal(v.practice.outcome,'victory');
 if(stage===5){assert.equal(v.practice.state.story.finisher,true);finishSeen=true;assert.equal(v.progression.story.choices.ids.length,17);}
 while(v.progression.story.phase!=='battle'&&!v.progression.story.completed){const phase=v.progression.story.phase;v=await api('choose',{phase,ids:rewards[phase]});}
}
assert.deepEqual(forced,['poseidon','hades']);assert.ok(bossSeen&&blessSeen&&tripleEnemy&&finishSeen);assert.ok(summonsSeen);assert.ok(phases.has(4));assert.equal(v.progression.characters.length,8);assert.equal(v.progression.guide,'zeus');assert.deepEqual(v.progression.items,['manzana','escudo']);
v=await api('acknowledge',{});assert.equal(v.acknowledged,true);assert.equal((await (await req('/api/beta-story/read',undefined,other.cookie)).json()).progression.story.stage,1);
// Store, mission rewards, real practice result, receipts and server-only progression operations.
const epoch=v.epoch,mass=v.progression.mass,eventId=crypto.randomUUID();
assert.equal((await req('/api/beta-story/invoke',{kind:'items',eventId},'')).status,404);
assert.equal((await req('/api/beta-story/internal-match',{epoch,eventId:'fake',entry:{kind:'practice'}})).status,404);
v=await api('invoke',{kind:'items',eventId});assert.equal(v.result.id,'pistola-laser');assert.equal(v.result.cost,0);assert.equal(v.progression.mass,mass);
const repeated=await api('invoke',{kind:'items',eventId});assert.deepEqual(repeated.result,v.result);assert.equal(repeated.progression.mass,v.progression.mass);
const quick={name:'Rápido',format:'quick',ids:v.progression.characters.slice(0,4),items:v.progression.items.slice(0,3)};
const normal={name:'Normal',format:'normal',ids:v.progression.characters,items:v.progression.items};
assert.equal((await req('/api/beta-story/save-teams',{teams:[{...quick,ids:['hades',...quick.ids.slice(1)]}]})).status,400);
v=await api('save-teams',{teams:[quick,normal]});assert.equal(v.teams.length,2);assert.equal(v.progression.missions.special.find(m=>m.id==='team').completed,true);
assert.equal((await req('/api/beta-story/claim',{period:'daily',id:'played'})).status,400);assert.equal((await req('/api/beta-story/claim',{period:'special',id:'team'},'')).status,404);const oldMass=v.progression.mass;v=await api('claim',{period:'special',id:'team'});assert.equal(v.progression.mass,oldMass+10);v=await api('claim',{period:'special',id:'team'});assert.equal(v.progression.mass,oldMass+10);
const beforePractice=v.progression.mass;
const init=await req('/api/practice',{format:'quick',mode:'singles',difficulty:'easy',leftTeam:quick.ids,leftItems:quick.items,rightTeam:['elemental-de-rayo'],rightItems:[]});
const started=await init.json();assert.equal(init.status,200,JSON.stringify(started));let practice=started.practice;const url='/api/practice/'+started.token;
for(let i=0;i<40&&practice.status==='playing';i++){
 const a=practice.state.leftActive.find(u=>u.hp>0);const choices=practice.state.leftTeam.filter(u=>u.hp>0&&!practice.state.leftActiveIndexes.includes(u.teamIndex));
 const body=practice.phase==='replacement'?{operation:'replacement',choices:[{slot:practice.state.needsReplacement.left[0],teamIndex:choices[0].teamIndex}]}:{operation:'turn',order:{move:'hit'}};
 const res=await req(url,body);const out=await res.json();assert.equal(res.status,200,JSON.stringify(out));practice=out.practice;
}
assert.equal(practice.status,'finished');assert.equal(practice.earnedMass,5);v=await api('read');assert.equal(v.progression.mass,beforePractice+5);assert.equal(v.progression.missions.daily[0].count,1);assert.deepEqual(v.progression.lastTeams.quick.ids,quick.ids);
await req(url);await req(url);assert.equal((await api('read')).progression.mass,beforePractice+5);
const b=await req('/api/practice',{format:'normal',mode:'singles',difficulty:'easy',leftTeam:normal.ids,leftItems:normal.items,rightTeam:['elemental-de-rayo']});assert.equal(b.status,200);
const abandoned=await b.json();await req('/api/practice/'+abandoned.token,{operation:'surrender'});assert.equal((await api('read')).progression.mass,beforePractice+5);
// Reset changes the epoch, preventing stale practice results from crediting the new profile.
v=await api('reset',{});assert.notEqual(v.epoch,epoch);assert.equal(v.progression.stage,undefined);assert.equal(v.progression.story.stage,1);assert.deepEqual(v.progression.characters,[]);assert.equal(v.practice,null);
// A deliberately fragile player still survives lethal hits in a narrative fight.
const fragile=structuredClone(catalog);fragile.entities.zeus.definition.hp=1;fragile.entities.zeus.definition.speed=0;fragile.moves.hit.definition.power=200;const p=createPractice({catalog:fragile,revision:'fragile',leftTeam:['zeus'],rightTeam:['elemental-de-agua'],story:{...STORY[0],forcedSwitches:[]},now:10});for(let i=0;i<4;i++){advancePractice(p,'turn',{order:{move:'guard'}},{catalog:fragile,now:20+i,random:()=>0});assert.equal(p.status,'playing');assert.equal(p.lastState.leftTeam[0].hp,1);}
assert.ok(readFileSync('public/index.html','utf8').includes('/beta-story-menu.js'));assert.ok(!readFileSync('public/__alpha/index.html','utf8').includes('/beta-story-menu.js'));
assert.ok(readFileSync('public/practice.html','utf8').includes('/api/beta-story/action'));
await req('/api/dev-preview/exit',{});assert.equal(stores.get(name).has('beta-story-preview-v1'),false);
console.log('Beta story: all five stages, exact choices, protected API, forced switches, waves, triple battle, 10× boss, blessings, KO safety, guest isolation, reset.');
// The narrative modifier applies to player damage only, after normal calculation.
const damageCatalog=structuredClone(catalog);damageCatalog.entities.zeus.definition.hp=1000;damageCatalog.entities['elemental-de-agua'].definition.hp=1000;damageCatalog.moves.hit.definition.power=80;
const {simulate}=await import('./battle-engine.js');
const baseArgs={left:'zeus',right:'elemental-de-agua',catalog:damageCatalog,turns:1,leftMove:'hit',rightMove:'guard',randomSource:()=>.5};
const isolatedStory={...STORY[0],waves:[{ids:['elemental-de-agua'],hp:1,damage:1}],forcedSwitches:[]};
const ordinaryDamage=1000-simulate(baseArgs).right.hp;assert.ok(ordinaryDamage>0);assert.equal(1000-simulate({...baseArgs,story:isolatedStory}).right.hp,Math.round(ordinaryDamage*1.25));
const enemyArgs={...baseArgs,leftMove:'guard',rightMove:'hit'};assert.equal(simulate({...enemyArgs,story:isolatedStory}).left.hp,simulate(enemyArgs).left.hp);
