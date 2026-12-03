import assert from 'node:assert/strict';
import {simulate} from './battle-engine.js';
const entity=(id,speed,ability)=>({id,name:id,definition:{types:['fuego'],hp:200,attack:80,defense:80,specialAttack:80,specialDefense:80,speed,moveIds:['fire','water','wait'],uniqueMoveId:'neutral',globalAbilityId:ability,uniqueAbilityId:'blank2'}});
const move=(id,type,category)=>({id,name:id,definition:{type,category,power:category==='status'?0:15,accuracy:0,criticalChance:0,priority:0,rules:[]}});
const rule=(type,value,event='on_attack',stat='speed',subject='self')=>({event,condition:{type,value,subject},conditions:[],target:'self',action:{type:'stat_change',stat,value:1},chance:100,duration:0,limit:0});
const make=()=>({entities:{a:entity('a',100,'test'),b:entity('b',10,'blank'),c:entity('c',90,'test'),d:entity('d',20,'blank')},moves:{fire:move('fire','fuego','physical'),water:move('water','agua','special'),wait:move('wait','agua','status'),neutral:move('neutral','neutral','physical')},abilities:{blank2:{id:'blank2',definition:{rules:[]}},blank:{id:'blank',definition:{rules:[]}},test:{id:'test',name:'test',definition:{rules:[]}}},fields:{},weathers:{},scenarios:{},statuses:{},effects:{}});
const run=(c,leftMove='fire',rightMove='wait')=>simulate({catalog:c,left:'a',right:'b',turns:1,leftMove,rightMove,randomSource:()=>0.75});
for(const [type,value,yes,no] of [['used_move_type','fuego','fire','water'],['used_move_type','neutral','neutral','fire'],['used_move_category','physical','fire','water'],['used_move_category','special','water','wait'],['used_move_category','status','wait','fire']]){
 const c=make();c.abilities.test.definition.rules=[rule(type,value)];
 assert.equal(run(c,yes).left.stages.speed,1,`${type}: ${value}`);
 assert.equal(run(c,no).left.stages.speed||0,0);
}
{
 const c=make();const r=rule('used_move_type','fuego');r.conditions=[{type:'used_move_category',value:'physical',operator:'AND',negate:false,subject:'self'}];c.abilities.test.definition.rules=[r,rule('used_move_type','fuego','turn_end','attack'),rule('used_move_category','physical','round_end','defense'),rule('used_move_type','fuego','on_hit','specialAttack')];
 c.abilities.blank.definition.rules=[rule('used_move_type','fuego','on_receive_attack','speed'),rule('used_move_type','fuego','on_receive_attack','attack','target')];
 const out=run(c);assert.equal(out.left.stages.speed,1);assert.equal(out.left.stages.specialAttack,1);assert.equal(out.left.stages.attack||0,0);assert.equal(out.left.stages.defense||0,0);assert.equal(out.right.stages.speed||0,0);assert.equal(out.right.stages.attack,1);
}
{
 const c=make();c.moves.fire.definition.rules=[rule('used_move_type','fuego','manual','attack')];assert.equal(run(c).left.stages.attack,1);
}
console.log('Ataque usado: tipo, clase, sujeto, eventos, Y, neutral y aislamiento OK');
import {validateRules} from './catalog-validation.js';
import {readFileSync} from 'node:fs';
for(const [type,valid,invalid] of [['used_move_type','neutral','bad'],['used_move_category','status','bad']]){
 const r=rule(type,valid);validateRules({rules:[r]},'abilities');r.condition.value=invalid;assert.throws(()=>validateRules({rules:[r]},'abilities'));
 const additional=rule('used_move_type','fuego');additional.conditions=[{type,value:valid,subject:'self',operator:'AND',negate:false}];validateRules({rules:[additional]},'abilities');additional.conditions[0].value=invalid;assert.throws(()=>validateRules({rules:[additional]},'abilities'));
}
const ui=readFileSync('public/editor/index.html','utf8');assert.ok(ui.includes('Ataque usado es tipo')&&ui.includes('Ataque usado es clase')&&ui.includes("['used_move_type','used_move_category'].includes(type.value)")&&ui.includes("['used_move_type','used_move_category'].includes(conditionType.value)"));
{
 const c=make();const r=rule('used_move_type','fuego');r.conditions=[{type:'used_move_category',value:'special',operator:'OR',negate:false,subject:'self'}];c.abilities.test.definition.rules=[r];assert.equal(run(c,'fire').left.stages.speed,1);assert.equal(run(c,'water').left.stages.speed,1);assert.equal(run(c,'wait').left.stages.speed||0,0);
 r.conditions=[{type:'used_move_category',value:'special',operator:'AND',negate:true,subject:'self'}];assert.equal(run(c,'fire').left.stages.speed,1);assert.equal(run(c,'water').left.stages.speed||0,0);
}
{
 const c=make();const a=rule('used_move_type','agua','on_hit','attack');const b=rule('used_move_type','fuego','on_hit','defense');const trigger=rule('used_move_type','fuego','on_hit');trigger.action={type:'attack',attack:{type:'agua',category:'special',power:15,accuracy:0,criticalChance:0,target:'target',chance:100,animate:false,rules:[a,b]}};trigger.target='target';c.moves.fire.definition.rules=[trigger];c.abilities.test.definition.rules=[rule('used_move_category','physical','on_hit','speed')];const out=run(c);assert.equal(out.left.stages.attack,1);assert.equal(out.left.stages.defense||0,0);assert.equal(out.left.stages.speed,1);
}
{
 const c=make();c.abilities.test.definition.rules=[rule('used_move_type','fuego'),rule('used_move_category','special','on_attack','attack')];const out=simulate({catalog:c,mode:'doubles',leftTeam:['a','c'],rightTeam:['b','d'],turns:1,leftOrders:[{actions:[{slot:0,move:'fire'},{slot:1,move:'water'}]}],rightOrders:[{actions:[{slot:0,move:'wait'},{slot:1,move:'wait'}]}],randomSource:()=>0.75});assert.equal(out.leftTeam[0].stages.speed,1);assert.equal(out.leftTeam[0].stages.attack||0,0);assert.equal(out.leftTeam[1].stages.speed||0,0);assert.equal(out.leftTeam[1].stages.attack,1);
}
