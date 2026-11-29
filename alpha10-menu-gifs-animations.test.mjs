import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const root=new URL('./public/',import.meta.url);
const html=readFileSync(new URL('index.html',root),'utf8');
const practice=readFileSync(new URL('practice.html',root),'utf8');
const worker=readFileSync(new URL('./worker.js',import.meta.url),'utf8');
const menu=readFileSync(new URL('ud-main-menu.js',root),'utf8');
const animation=readFileSync(new URL('battle-visuals.js',root),'utf8');
for(const s of [html,practice]){
 assert.match(s,/function udIdleGif/,'URL GIF publicada opcional');
 assert.match(s,/udPublishedIdleGifs=new Set/,'GIFs de catálogo publicados');
 assert.match(s,/class="ud-idle-gif"/,'GIF en batalla');
 assert.match(s,/class="battle-sprite-sheet"/,'PNG original permanece');
 assert.match(s,/function udAnimateItemUsed\(e\)/,'animación consumible');
 assert.match(s,/ud-consume-flight/,'consumible usa sprite viajero');
 assert.match(s,/getBoundingClientRect\(\)/,'coordenadas desde el elemento real');
}
assert.match(html,/id="udMenuPlay"/);assert.match(html,/id="udPlayPanel"/);assert.match(html,/class="ud-home-right"/);
assert.match(menu,/udRotateHomeScene/);assert.match(menu,/fetch\('\/api\/menu-scenes'/);assert.doesNotMatch(menu,/const scenes=\[/,'los fondos no tienen lista fija');
assert.match(animation,/const positions=\(hit\?\[hit\]:candidates\)/,'impacto físico dirige al personaje que recibió el golpe');
assert.match(worker,/idleMatch=url.pathname.match/,'ruta R2 pública GIF');
assert.match(worker,/idleGifs:Object.keys/,'catálogo expone vistas disponibles');
assert.doesNotMatch(html,/Combates por turnos · Alpha pública/);
console.log('Alpha 1.0: menú, rutas GIF, fallback PNG y animación dinámica: OK');
