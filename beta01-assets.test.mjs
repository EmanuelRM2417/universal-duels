import assert from 'node:assert/strict';import {betaAssetsEditorApi,inspectBetaAsset,BETA_ASSET_KEY} from './beta-assets.js';
class KV{constructor(){this.m=new Map()}async get(k,t){const v=this.m.get(k);return v==null?null:t==='json'?JSON.parse(v):v}async put(k,v){this.m.set(k,v)}}
class R2{constructor(){this.m=new Map()}async put(k,v){this.m.set(k,v)}async head(k){return this.m.has(k)?{size:this.m.get(k).length}:null}async get(k){return this.m.has(k)?{body:this.m.get(k)}:null}}
const env={EDITOR_DRAFTS:new KV(),PUBLIC_CONTENT:new KV(),EDITOR_SPRITES:new R2()};
const gif=Uint8Array.from([71,73,70,56,57,97,64,0,64,0,0,0,0,59]);
const png=new Uint8Array(33);png.set([137,80,78,71,13,10,26,10]);png.set([73,72,68,82],12);new DataView(png.buffer).setUint32(16,64);new DataView(png.buffer).setUint32(20,64);
assert.deepEqual(inspectBetaAsset(gif,'portal','image/gif'),{width:64,height:64});assert.throws(()=>inspectBetaAsset(png,'portal','image/png'));
async function call(path='',method='GET',body,mime='application/json',origin='https://test.example'){const url='https://test.example/editor-api/beta-assets'+path,req=new Request(url,{method,headers:{Origin:origin,'Content-Type':mime},...(body===undefined?{}:{body:body instanceof Uint8Array?body:JSON.stringify(body)})});return betaAssetsEditorApi(req,env,new URL(url));}
assert.equal((await call('/portal','PUT',gif,'image/gif')).status,200);assert.equal((await call('/singles','PUT',png,'image/png')).status,200);assert.equal(await env.PUBLIC_CONTENT.get(BETA_ASSET_KEY,'json'),null);
assert.equal((await call('/portal')).headers.get('Content-Type'),'image/gif');assert.equal((await call('/portal','PUT',gif,'image/gif','https://evil.test')).status,403);
let r=await call('/apply','POST',{confirm:true,expectedRevision:null});assert.equal(r.status,200);const {revision}=await r.json();assert.ok((await env.PUBLIC_CONTENT.get(BETA_ASSET_KEY,'json')).assets.portal.key);
assert.equal((await call('/apply','POST',{confirm:true,expectedRevision:null})).status,409);
assert.equal((await call('/portal','DELETE')).status,200);assert.ok((await env.PUBLIC_CONTENT.get(BETA_ASSET_KEY,'json')).assets.portal);r=await call('/apply','POST',{confirm:true,expectedRevision:revision});assert.equal(r.status,200);assert.equal((await env.PUBLIC_CONTENT.get(BETA_ASSET_KEY,'json')).assets.portal,undefined);
console.log('Beta Editor assets: private draft, GIF/PNG validation, explicit publication, revision and origin safeguards.');
