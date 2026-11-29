import assert from 'node:assert/strict';
import {validateEntity,simulate} from './battle-engine.js';

const entity=(id,hp)=>({id,name:id,definition:{types:['fuego'],hp,attack:100,defense:100,specialAttack:100,specialDefense:100,speed:100,moveIds:['a','b','c'],uniqueMoveId:'d',globalAbilityId:'x',uniqueAbilityId:'y'}});
for(const hp of [0,1,500,501,999,1000])assert.doesNotThrow(()=>validateEntity(entity('test',hp)),`PS ${hp} debe ser válido`);
for(const hp of [-1,1001,1500,5.5])assert.throws(()=>validateEntity(entity('test',hp)),`PS ${hp} debe ser inválido`);
const move=id=>({id,name:id,definition:{type:'fuego',category:'physical',power:10,accuracy:100,criticalChance:0,priority:0,cooldown:0,rules:[]}});
const catalog={entities:{left:entity('left',1000),right:entity('right',501)},moves:Object.fromEntries(['a','b','c','d'].map(id=>[id,move(id)])),abilities:{x:{id:'x',definition:{rules:[]}},y:{id:'y',definition:{rules:[]}}},effects:{}};
const result=simulate({catalog,left:'left',right:'right',turns:0});
assert.equal(result.left.maxHp,1000);
assert.equal(result.left.hp,1000);
assert.equal(result.right.maxHp,501);
console.log('PASS: PS de personaje 0–1000 y motor sin truncamiento a 500');
