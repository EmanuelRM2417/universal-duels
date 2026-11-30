import assert from 'node:assert/strict';
import { simulate } from './battle-engine.js';
const rule=(action,target='self',duration=0,delayTurns=0)=>({event:'manual',target,action,chance:100,duration,delayTurns,limit:0,condition:{type:'always',value:''},conditions:[],operator:'AND',negate:false});
const ent=(id)=>({id,name:id,definition:{hp:500,attack:100,defense:100,specialAttack:100,specialDefense:100,speed:100,types:['agua'],moveIds:['special','idle','idle'],uniqueMoveId:'idle',globalAbilityId:'ab',uniqueAbilityId:'ab'}});
const move=(id,rules=[])=>({id,name:id,definition:{type:'agua',category:'status',targeting:'self',kind:'global',power:0,accuracy:0,criticalChance:0,priority:0,cooldown:0,rules}});
const base=()=>({entities:{a:ent('a'),b:ent('b'),c:ent('c')},moves:{special:move('special'),idle:move('idle')},abilities:{ab:{id:'ab',definition:{kind:'global',rules:[]}}},effects:{},statuses:{},items:{}});
const sim=(catalog,rounds=1,extra={})=>simulate({mode:'singles',chart:{},catalog,leftTeam:['a','c'],rightTeam:['b'],leftMove:'special',rightMove:'idle',turns:rounds,randomSource:()=>0.49,...extra});
// Exactly one equally likely choice, whose chosen child can itself be a group.
for(const [rand,attackStage] of [[0,2],[0.999,1]]){
 const c=base();c.moves.special.definition.rules=[rule({type:'roulette',rules:[rule({type:'effect_group',rules:[rule({type:'stat_change',stat:'attack',value:1}),rule({type:'stat_change',stat:'attack',value:1})]}),rule({type:'stat_change',stat:'attack',value:1})]})];
 const out=sim(c,1,{randomSource:()=>rand});
 assert.equal(out.left.stages.attack,attackStage,'exactly one roulette result triggers, including its full group');
}
// Scheduling waits, then executes even when owner is action locked, without a passive idle narrator.
{
 const c=base();
 c.moves.special.definition.rules=[rule({type:'stat_change',stat:'attack',value:1},'self',0,1),rule({type:'prevent_moving'},'self',1)];
 const first=sim(c,1,{includeCheckpoint:true});
 assert.equal(first.left.stages.attack??0,0,'delayed effect does not act immediately');
 assert.ok(first.checkpoint.teams[0][0].effects.some(e=>e.id==='movement_locked'),'movement lock persists through the initial turn');
 const next=sim(c,2,{resume:first.checkpoint,leftOrders:[{actions:[{move:'special'}]},{actions:[{slot:0,idle:true}]}],includeCheckpoint:true});
 assert.equal(next.left.stages.attack,1,'delayed effect triggers while owner locked');
 assert.ok(!next.log.some(s=>s.includes('a no hizo nada')),'do not narrate idle while an automatic action triggers');
}
// Leaving the field on round two cancels actions scheduled for round three.
{
 const c=base();c.moves.special.definition.rules=[rule({type:'stat_change',stat:'attack',value:1},'self',0,2)];
 const first=sim(c,1,{includeCheckpoint:true});
 assert.equal(first.checkpoint.deferredEffects.length,1);
 const second=sim(c,2,{resume:first.checkpoint,includeCheckpoint:true,leftOrders:[{actions:[{move:'special'}]},{actions:[{switch:1}]}]});
 assert.equal(second.checkpoint.deferredEffects.length,0,'deferred jobs are removed when owner switches out');
 const third=sim(c,3,{resume:second.checkpoint,leftOrders:[{actions:[{move:'special'}]},{actions:[{switch:1}]},{actions:[{move:'idle'}]}]});
 assert.equal(third.leftTeam[0].stages.attack??0,0,'the removed delayed action never executes');
}
// Delayed groups preserve all their children and no random roll is made twice.
{
 const c=base(); c.moves.special.definition.rules=[rule({type:'effect_group',rules:[rule({type:'stat_change',stat:'speed',value:1}),rule({type:'stat_change',stat:'attack',value:1})]},'self',0,1)];
 const first=sim(c,1,{includeCheckpoint:true});
 assert.equal(first.left.stages.speed??0,0);
 const next=sim(c,2,{resume:first.checkpoint,leftOrders:[{actions:[{move:'special'}]},{actions:[{move:'idle'}]}]});
 assert.equal(next.left.stages.speed,1);assert.equal(next.left.stages.attack,1);
}
console.log('Alpha 1.0: ruleta, grupos, retardo, cancelación al salir y bloqueo de acciones: OK');
