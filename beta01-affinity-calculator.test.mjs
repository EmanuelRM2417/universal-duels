import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
await import('./public/type-affinities.js');
const A=globalThis.UDAffinities;
const src=fs.readFileSync('battle-engine.js','utf8');
const declaration=src.match(/^function relationBonus\(moveType,defender,state\)\{[^\n]+/m)[0];
const ctx=vm.createContext({});vm.runInContext(declaration,ctx);
const values=['neutral','eficaz','ineficaz','inmune'];
for(let count=1;count<=3;count++)for(let i=0;i<4**count;i++){
 const defenders=A.types.slice(1,count+1),chart={fuego:{}};let x=i;for(const t of defenders){chart.fuego[t]=values[x%4];x=Math.floor(x/4);}
 ctx.chart=chart;ctx.defenders=defenders;const actual=vm.runInContext("relationBonus('fuego',{types:defenders},{chart})",ctx);const expected=A.evaluate(chart,'fuego',defenders);
 const relationships=Object.values(chart.fuego);const net=relationships.filter(x=>x==='eficaz').length-relationships.filter(x=>x==='ineficaz').length;
 assert.equal(expected.group,relationships.includes('inmune')?'immune':net===0?'neutral':net>0?'up'+net:'down'+(-net));
 assert.equal(expected.immune,actual.immune);if(!actual.immune)assert.equal(expected.percent,Math.round(actual.bonus*100));
}
const chart={fuego:{agua:'eficaz',roca:'ineficaz',metal:'eficaz'},rayo:{agua:'inmune',metal:'eficaz'}};
assert.equal(A.evaluate(chart,'fuego',['agua','roca']).percent,0);
assert.equal(A.evaluate(chart,'fuego',['agua','roca','metal']).percent,30);
assert.equal(A.evaluate(chart,'rayo',['agua','metal']).group,'immune');
assert.equal(A.groups(chart,['agua','roca']).neutral.find(x=>x.type==='fuego').percent,0);
assert.equal(Object.values(A.groups(chart,['agua'])).flat().length,20);
assert.equal(Object.values(A.groups(chart,['agua'],'fuego')).flat().length,20);
assert.equal(A.evaluate({planta:{agua:'eficaz',fuego:'ineficaz'}},'planta',['agua','fuego']).group,'neutral');
assert.equal(A.evaluate({planta:{agua:'eficaz',fuego:'ineficaz',metal:'ineficaz'}},'planta',['agua','fuego','metal']).group,'down1');
console.log('Affinity calculation matches engine in all 84 synthetic combinations.');
