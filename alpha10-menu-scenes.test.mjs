import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {inspectScenePng,menuScenesEditorApi,sceneIdFromName,normalizeMenuScenes,MENU_PUBLIC_KEY} from './menu-scenes.js';

class KV{constructor(){this.m=new Map()} async get(key,type){let value=this.m.get(key);return value==null?null:type==='json'?JSON.parse(value):value} async put(key,value){this.m.set(key,value)}}
class R2{constructor(){this.m=new Map()} async put(key,bytes){this.m.set(key,new Uint8Array(bytes))} async get(key){const bytes=this.m.get(key);return bytes?{body:bytes}:null} async head(key){return this.m.has(key)?{size:this.m.get(key).length}:null}}
// PNG mínimo válido en la prueba del contrato de metadatos; el navegador valida además el decodificador.
function png(w,h){const b=new Uint8Array(37);b.set([137,80,78,71,13,10,26,10],0);const dv=new DataView(b.buffer);dv.setUint32(8,13);b.set([73,72,68,82],12);dv.setUint32(16,w);dv.setUint32(20,h);b[24]=8;b[25]=6;b[26]=0;return b}
function req(path,method='GET',body,contentType){const url='https://editor.example'+path;const options={method,headers:{Origin:'https://editor.example',...(contentType?{'Content-Type':contentType}:{})}};if(body!==undefined)options.body=typeof body==='string'||body instanceof Uint8Array?body:JSON.stringify(body);return new Request(url,options)}
const draft=new KV(),pub=new KV(),r2=new R2(),env={EDITOR_DRAFTS:draft,PUBLIC_CONTENT:pub,EDITOR_SPRITES:r2};
async function call(path,method='GET',body,type){const request=req(path,method,body,type),res=await menuScenesEditorApi(request,env,new URL(request.url));return{status:res.status,body:res.headers.get('Content-Type')==='image/png'?new Uint8Array(await res.arrayBuffer()):await res.json()}}
assert.equal(sceneIdFromName('Isla de Pascua'),'isla-de-pascua');
assert.equal(sceneIdFromName('Japón antiguo'),'japon-antiguo');
assert.deepEqual(inspectScenePng(png(1920,1080)),{width:1920,height:1080});
assert.throws(()=>inspectScenePng(png(600,400)),/horizontal/);assert.deepEqual(inspectScenePng(png(1536,1024)),{width:1536,height:1024});
assert.throws(()=>inspectScenePng(png(1200,1200)),/16:9/);
assert.deepEqual(normalizeMenuScenes([{id:'hack',key:'https://evil',name:'X',enabled:true}]),[]);
assert.equal((await call('/editor-api/menu-scenes')).body.scenes.length,0);
let r=await call('/editor-api/menu-scenes?name=Isla%20de%20Pascua','POST',png(1920,1080),'image/png');
assert.equal(r.status,200);assert.equal(r.body.id,'isla-de-pascua');assert.equal(r.body.enabled,false,'nuevos fondos empiezan desactivados');
const beforePublish=await call('/editor-api/menu-scenes');assert.equal(beforePublish.body.scenes.length,1);assert.equal(await pub.get(MENU_PUBLIC_KEY,'json'),null);
assert.equal((await call('/editor-api/menu-scenes/isla-de-pascua/image')).body.length,37);
await call('/editor-api/menu-scenes/isla-de-pascua','PATCH',{enabled:true},'application/json');
r=await call('/editor-api/menu-scenes/apply','POST',{confirm:true,expectedRevision:null},'application/json');assert.equal(r.status,200);assert.equal(r.body.active,1);
const first=await pub.get(MENU_PUBLIC_KEY,'json');assert.equal(first.scenes[0].enabled,true);assert.equal(first.scenes[0].name,'Isla de Pascua');const firstKey=first.scenes[0].key;
// Sustituir PNG no cambia el publicado hasta pulsar «Aplicar al menú».
r=await call('/editor-api/menu-scenes?name=Isla%20de%20Pascua','POST',png(1280,720),'image/png');assert.equal(r.status,200);
assert.equal((await pub.get(MENU_PUBLIC_KEY,'json')).scenes[0].key,firstKey);
const badRevision=await call('/editor-api/menu-scenes/apply','POST',{confirm:true,expectedRevision:'stale'},'application/json');assert.equal(badRevision.status,409);
r=await call('/editor-api/menu-scenes/apply','POST',{confirm:true,expectedRevision:first.revision},'application/json');assert.equal(r.status,200);const second=await pub.get(MENU_PUBLIC_KEY,'json');assert.notEqual(second.scenes[0].key,firstKey);
// Desactivar no elimina bytes, pero retira el fondo de la lista pública.
await call('/editor-api/menu-scenes/isla-de-pascua','PATCH',{enabled:false},'application/json');
await call('/editor-api/menu-scenes/apply','POST',{confirm:true,expectedRevision:second.revision},'application/json');
const third=await pub.get(MENU_PUBLIC_KEY,'json');assert.equal(third.scenes[0].enabled,false);assert.ok(await r2.head(firstKey));
await call('/editor-api/menu-scenes/isla-de-pascua','DELETE');
await call('/editor-api/menu-scenes/apply','POST',{confirm:true,expectedRevision:third.revision},'application/json');
assert.equal((await pub.get(MENU_PUBLIC_KEY,'json')).scenes.length,0);
// PNG inválido y origen ajeno se rechazan.
assert.equal((await call('/editor-api/menu-scenes?name=Mal','POST',new Uint8Array([1,2,3]),'image/png')).status,400);
const foreign=new Request('https://editor.example/editor-api/menu-scenes',{method:'POST',headers:{Origin:'https://evil.example','Content-Type':'image/png'},body:png(1920,1080)});
assert.equal((await menuScenesEditorApi(foreign,env,new URL(foreign.url))).status,403);
const editor=readFileSync(new URL('./public/editor/index.html',import.meta.url),'utf8');
const script=readFileSync(new URL('./public/editor/menu-scenes.js',import.meta.url),'utf8');
const worker=readFileSync(new URL('./worker.js',import.meta.url),'utf8');
assert.match(editor,/data-view="menu-scenes"/);assert.match(editor,/id="udScenesGrid"/);assert.match(editor,/id="udSceneFullView"/);
assert.match(script,/dialog.showModal/);assert.match(editor,/Seleccionar PNG/);assert.match(readFileSync(new URL('./public/editor/menu-scenes.css',import.meta.url),'utf8'),/object-fit:contain/);
assert.match(worker,/verifyEditorAccess/);assert.match(worker,/menuScenesEditorApi\(request,env,url\)/);
console.log('Galería privada: carga, vista previa, activación, reemplazo, publicación atómica, borrado y seguridad correctos.');
