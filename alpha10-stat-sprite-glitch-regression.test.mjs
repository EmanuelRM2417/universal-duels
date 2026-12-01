import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const src=readFileSync('public/battle-ui-stability.js','utf8');
const context={window:{}};
runInNewContext(src,context,{filename:'battle-ui-stability.js'});
const {parseStatNotice,sameSpriteSources,replaceStage}=context.window.UDBattleStability;
assert.equal(typeof replaceStage,'function');
const units=[{name:'Fénix',side:'left',teamIndex:2,activeSlot:0},{name:'Libélula',side:'right',teamIndex:5,activeSlot:0}];
const find=name=>{const m=String(name).match(/^@@(L|R)@@(.+)$/);if(!m)return units.find(u=>u.name===name);return units.find(u=>u.name===m[2]&&u.side===(m[1]==='L'?'left':'right'));};
const cases=[
  ['Ataque de @@L@@Fénix subió +2.','attack',2,'left',2],
  ['Ataque especial de @@L@@Fénix bajó -2.','specialAttack',-2,'left',2],
  ['Defensa especial de @@R@@Libélula subió +3.','specialDefense',3,'right',5],
  ['Velocidad de @@R@@Libélula bajó -1 por Aura.','speed',-1,'right',5],
  ['Probabilidad de crítico de @@L@@Fénix subió +1.','criticalChance',1,'left',2],
];
for(const [line,stat,delta,side,teamIndex] of cases){
  const actual=parseStatNotice(line,find);
  assert.equal(actual?.stat,stat,`estadística narrada de ${line}`);
  assert.equal(actual?.delta,delta,`dirección narrada de ${line}`);
  assert.equal(actual?.side,side);
  assert.equal(actual?.teamIndex,teamIndex);
}
assert.equal(parseStatNotice('Fénix recibe 10 de daño.',find),null);
assert.equal(parseStatNotice('Ataque de @@L@@Desconocido subió +2.',find),null);
assert.equal(parseStatNotice('Ataque especial de @@L@@Fénix bajó -2 por Aura.',find)?.stat,'specialAttack');
const sprite=(png,gif,view='')=>({dataset:{view},querySelector(selector){const src=selector==='.battle-sprite-sheet'?png:gif;return src?{getAttribute(k){return k==='src'?src:null}}:null;}});
assert.equal(sameSpriteSources(sprite('/same.png','/same.gif'),sprite('/same.png','/same.gif')),true);
assert.equal(sameSpriteSources(sprite('/same.png','/same.gif'),sprite('/same.png','/changed.gif')),false);
assert.equal(sameSpriteSources(sprite('/same.png','/same.gif'),sprite('/changed.png','/same.gif')),false);
assert.equal(sameSpriteSources(sprite('/same.png','/same.gif'),sprite('/same.png','/same.gif','back')),false);
for(const page of ['index.html','practice.html']){
 const html=readFileSync(`public/${page}`,'utf8');
 assert.match(html,/<script src="\/battle-ui-stability\.js"><\/script>/);
 assert.match(html,/window\.UDBattleStability\.replaceStage\(\$\('battleStage'\),/);
 assert.match(html,/window\.UDBattleStability\.parseStatNotice\(lines\[k\],findUnitByIdentity\)/);
 assert.match(html,/data-team-index="\$\{Number\(u\.teamIndex\)\}" data-character-id="\$\{esc\(u\.id\)\}"/);
 assert.doesNotMatch(html,/\.battle-sprite-window:has\(>\.ud-idle-gif\)>\.battle-sprite-sheet\{opacity:0\}/);
}
const renderer=readFileSync('public/sprite-renderer.js','utf8');
assert.match(renderer,/udSpriteRenderPending===renderKey/,'evita múltiples decodificaciones simultáneas');
console.log('Stats narrados exactos, sprites persistentes y protección de decodificación: OK');
