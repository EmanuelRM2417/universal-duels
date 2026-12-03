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
let v=await api('read');assert.deepEqual(v.progression.characters,[]);assert.equal(v.progression.story.stage,1);assert.equal(v.presentation.lines[0],'Hola, maestro.');
assert.equal((await req('/api/beta-story/choose',{phase:'god',ids:['zeus']})).status,400);
const rewards={god:['zeus'],elemental1:['elemental-de-agua'],animal:['ajolote'],elemental3:['elemental-de-metal'],elemental4:['elemental-de-luz'],elementals5:['elemental-de-fuego','elemental-de-divinidad']};
let forced=[],bossSeen=false,blessSeen=false,tripleEnemy=false,finishSeen=false;
for(let stage=1;stage<=5;stage++){
 v=await api('start',{});assert.equal(v.practice.state.story.stage,stage);const first=structuredClone(v.practice);const resumed=await api('start',{});assert.deepEqual(resumed.practice,first);
 assert.equal(first.state.rightTeam[0].maxHp,stage<=2?50:stage<=4?75:100);
 if(stage===1){assert.deepEqual(first.state.leftTeam.map(a=>a.id),['zeus','poseidon','hades']);assert.deepEqual(first.state.items.left,[]);}
 if(stage===3)assert.deepEqual(first.state.items.left,['manzana','escudo']);
 if(stage===5){assert.equal(first.state.rightActive.length,3);assert.equal(first.state.leftActive.length,2);assert.ok(!first.state.leftTeam.some(a=>a.id==='hades'));tripleEnemy=true;}
 for(let i=0;i<100&&v.practice.status==='playing';i++){
  const p=v.practice,s=p.state;
  if(s.story.boss&&!bossSeen){bossSeen=true;assert.equal(s.rightActive.filter(a=>a.hp>0).length,1);assert.equal(s.rightActive[0].maxHp,1000);assert.equal(s.leftActive.length,3);assert.equal(s.story.lockSwitch,true);assert.ok(s.leftActive.every(a=>a.stages.attack===3&&a.hp===a.maxHp));assert.equal((await req('/api/beta-story/action',{operation:'turn',round:p.round,phase:p.phase,order:{actions:[{slot:0,switch:1},{slot:1,move:'hit',target:{side:'right',slot:0}},{slot:2,move:'hit',target:{side:'right',slot:0}}]}})).status,400);}
  if(stage===4&&s.story.wave===1&&!blessSeen){blessSeen=true;assert.equal(s.rightActive[0].maxHp,150);assert.ok(s.leftActive.some(a=>a.id==='zeus'));assert.ok(s.leftActive.every(a=>a.hp===a.maxHp&&a.stages.attack===5));}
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
assert.deepEqual(forced,['poseidon','hades']);assert.ok(bossSeen&&blessSeen&&tripleEnemy&&finishSeen);assert.equal(v.progression.characters.length,8);assert.equal(v.progression.guide,'zeus');assert.deepEqual(v.progression.items,['manzana','escudo']);
v=await api('acknowledge',{});assert.equal(v.acknowledged,true);assert.equal((await (await req('/api/beta-story/read',undefined,other.cookie)).json()).progression.story.stage,1);
v=await api('reset',{});assert.equal(v.progression.story.stage,1);assert.deepEqual(v.progression.characters,[]);assert.equal(v.practice,null);
// A deliberately fragile player still survives lethal hits in a narrative fight.
const fragile=structuredClone(catalog);fragile.entities.zeus.definition.hp=1;fragile.entities.zeus.definition.speed=0;fragile.moves.hit.definition.power=200;const p=createPractice({catalog:fragile,revision:'fragile',leftTeam:['zeus'],rightTeam:['elemental-de-agua'],story:{...STORY[0],forcedSwitches:[]},now:10});for(let i=0;i<4;i++){advancePractice(p,'turn',{order:{move:'guard'}},{catalog:fragile,now:20+i,random:()=>0});assert.equal(p.status,'playing');assert.equal(p.lastState.leftTeam[0].hp,1);}
assert.ok(readFileSync('public/index.html','utf8').includes('/beta-story-menu.js'));assert.ok(!readFileSync('public/__alpha/index.html','utf8').includes('/beta-story-menu.js'));
assert.ok(readFileSync('public/practice.html','utf8').includes('/api/beta-story/action'));
await req('/api/dev-preview/exit',{});assert.equal(stores.get(name).has('beta-story-preview-v1'),false);
console.log('Beta story: all five stages, exact choices, protected API, forced switches, waves, triple battle, 10× boss, blessings, KO safety, guest isolation, reset.');
