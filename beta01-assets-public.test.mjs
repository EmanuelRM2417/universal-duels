import assert from 'node:assert/strict';import {betaAssetsPublic} from './beta-assets-public.js';
const key='beta-assets/portal-12345678-1234-1234-1234-123456789012.gif';const assets={portal:{key,mime:'image/gif'},bad:{key:'outside',mime:'image/png'},singles:{key:'outside',mime:'image/png'}};
const env={PUBLIC_CONTENT:{get:async()=>({revision:'v1',assets})},PUBLIC_SPRITES:{get:async id=>id===key?{body:new Uint8Array([71,73,70])}:null}};
async function get(path){const r=new Request('https://test.example'+path);return betaAssetsPublic(r,env,new URL(r.url));}
assert.deepEqual((await (await get('/api/beta-assets')).json()).assets,{portal:'/api/beta-assets/portal?v=v1'});assert.equal((await get('/api/beta-assets/portal')).headers.get('Content-Type'),'image/gif');assert.equal((await get('/api/beta-assets/singles')).status,404);console.log('Beta published assets: manifest allowlist, safe R2 keys, GIF MIME.');
