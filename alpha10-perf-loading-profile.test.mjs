import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const read=file=>fs.readFileSync(new URL(file,import.meta.url),'utf8');
const html=read('./public/index.html'),practice=read('./public/practice.html'),catalog=read('./public/catalog.html');
const css=read('./public/ud-loading-screen.css'),source=read('./public/ud-loading-screen.js');
assert.match(html,/data-avatar-customizable="true"/);
assert.match(html,/src="\/assets\/profile-default\.svg"/);
assert.doesNotMatch(html,/id="udProfileOpen"[^>]*><img[^>]+universal-duels-logo/);
for(const s of [html,practice]){assert.match(s,/id="udLoadingScreen"/);assert.match(s,/ud-loading-screen\.js/);assert.match(s,/ud-loading-screen\.css/);}
assert.match(css,/\.ud-loading-track/);
assert.match(html,/UDLoadingScreen\?\.begin\('Entrando al combate/);
assert.match(html,/UDLoadingScreen\?\.begin\('Saliendo de la sala/);
assert.match(practice,/UDLoadingScreen\?\.begin\('Entrando al entrenamiento/);
assert.match(catalog,/function prepareCatalogIndex/);
assert.match(catalog,/function characterSearchMatch/);
assert.match(catalog,/requestAnimationFrame\(render\)/);
assert.match(read('./public/sprite-renderer.js'),/MAX_DECODED_SPRITES = 24/);
let id=0;const timers=new Map(),listener=new Map(),elements={};
for(const name of ['udLoadingScreen','udLoadingBar','udLoadingMessage'])elements[name]={hidden:false,style:{},textContent:''};
const context={document:{getElementById:id=>elements[id],readyState:'loading'},window:{addEventListener:(event,handler)=>listener.set(event,handler)},setTimeout:(fn,time)=>{timers.set(++id,{fn,time});return id;},clearTimeout:tid=>timers.delete(tid),requestAnimationFrame:fn=>fn()};
vm.runInNewContext(source,context);
const ui=context.window.UDLoadingScreen;
assert.ok(ui,'loading API available');
ui.begin('Entrando al combate…');assert.equal(elements.udLoadingScreen.hidden,false);assert.equal(elements.udLoadingMessage.textContent,'Entrando al combate…');
ui.finish();assert.equal(elements.udLoadingBar.style.width,'100%');
for(const [tid,task] of [...timers])if(task.time===180){task.fn();timers.delete(tid);}
assert.equal(elements.udLoadingScreen.hidden,true);
console.log('Pantalla de carga, transiciones, avatar genérico y optimizaciones del catálogo: OK');
