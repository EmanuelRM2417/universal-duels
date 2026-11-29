import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import worker from './worker.js';
class KV{constructor(data){this.data=data} async get(key,type){const item=this.data[key];return item==null?null:type==='json'?item:item}}
const manifest={revision:'abc-123',scenes:[{id:'japon-antiguo',name:'Japón antiguo',key:'menu-scenes/images/japon-antiguo-v1.png',enabled:true},{id:'isla-de-pascua',name:'Isla de Pascua',key:'menu-scenes/images/isla-de-pascua-v1.png',enabled:false}]};
const env={PUBLIC_CONTENT:new KV({'public-v1:menu-scenes':manifest}),PUBLIC_SPRITES:{async get(key){return key===manifest.scenes[0].key?{body:new Uint8Array([137,80,78,71])}:null}}};
const list=await worker.fetch(new Request('https://universalduels.com/api/menu-scenes'),env);assert.equal(list.status,200);assert.equal(list.headers.get('Cache-Control'),'no-store');
const data=await list.json();assert.equal(data.scenes.length,1);assert.deepEqual(data.scenes[0],{id:'japon-antiguo',name:'Japón antiguo',url:'/api/menu-scenes/japon-antiguo?v=abc-123'});
const visible=await worker.fetch(new Request('https://universalduels.com/api/menu-scenes/japon-antiguo'),env);assert.equal(visible.status,200);assert.equal(visible.headers.get('Content-Type'),'image/png');
const hidden=await worker.fetch(new Request('https://universalduels.com/api/menu-scenes/isla-de-pascua'),env);assert.equal(hidden.status,404);
const nonexistent=await worker.fetch(new Request('https://universalduels.com/api/menu-scenes/none'),env);assert.equal(nonexistent.status,404);
const none=await worker.fetch(new Request('https://universalduels.com/api/menu-scenes'),{PUBLIC_CONTENT:new KV({})});assert.equal((await none.json()).scenes.length,0);
const menu=readFileSync(new URL('./public/ud-main-menu.js',import.meta.url),'utf8');
assert.match(menu,/fetch\('\/api\/menu-scenes'/);assert.match(menu,/preload\(scene.url\)/);assert.doesNotMatch(menu,/const scenes=\[/);
console.log('Main: solo fondos activos, imagen protegida, vacío y menú dinámico correctos.');
