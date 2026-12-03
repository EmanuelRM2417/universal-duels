import assert from 'node:assert/strict';
import fs from 'node:fs';
import worker,{Room} from './worker.js';
const origin='https://universalduels.com';
const suppliedPin=process.env.UD_TEST_PREVIEW_PIN;
const wrongPin='invalid-test-code';
const objects=new Map();const lookup=[];
const env={UD_LIMITED_ACCESS:'true',PUBLIC_CONTENT:{get:async()=>null},ASSETS:{fetch:async req=>new Response(new URL(req.url).pathname,{headers:{'Cache-Control':'public,max-age=60'}})}};
env.ROOMS={idFromName:n=>n,get:name=>{
 lookup.push(name);
 if(!objects.has(name)){const map=new Map();const storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),delete:async k=>map.delete(k),setAlarm:async()=>{}};objects.set(name,new Room({storage},env));}
 return {fetch:(url,opts)=>objects.get(name).fetch(url instanceof Request?url:new Request(url,opts))};
}};
function req(path,{method='GET',cookie='',body,ip='192.0.2.1',originHeader=origin}={}){return new Request(origin+path,{method,headers:{Cookie:cookie,Origin:originHeader,'CF-Connecting-IP':ip,'Content-Type':'application/json'},...(body!==undefined?{body:JSON.stringify(body)}:{})});}
const go=(path,opts)=>worker.fetch(req(path,opts),env);
assert.equal(await (await go('/')).text(),'/__alpha/index.html');
assert.equal(await (await go('/practice.html')).text(),'/__alpha/practice.html');
assert.equal(await (await go('/team-builder.js')).text(),'/__alpha/team-builder.js');
for(const path of ['/__alpha/index.html','/%5f%5falpha/index.html','//index.html','/INDEX.HTML','/index.html/'])assert.equal((await go(path)).status,404,path);
assert.equal((await go('/api/beta-assets')).status,404);
assert.equal((await go('/api/auth/google',{method:'POST',body:{}})).status,503);
assert.equal((await go('/api/dev-preview/enter',{method:'POST',body:{password:'wrong'}})).status,403);
assert.equal((await go('/api/dev-preview/enter',{method:'POST',body:{password:wrongPin},originHeader:'https://other.test'})).status,403);
let cookie;
if(suppliedPin){
 const good=await go('/api/dev-preview/enter',{method:'POST',body:{password:suppliedPin}});assert.equal(good.status,200);
 const set=good.headers.get('Set-Cookie');assert.match(set,/^__Host-ud_preview=[a-f0-9]{64}; Path=\/; Secure; HttpOnly; SameSite=Strict$/);cookie=set.split(';')[0];
}else{
 const bytes=crypto.getRandomValues(new Uint8Array(32));const raw=Buffer.from(bytes).toString('hex');
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw))).toString('hex');
 const created=await env.ROOMS.get('beta-preview-session:'+hash).fetch('https://room.internal/preview/create',{method:'POST',body:'{}'});assert.equal(created.status,200);cookie='__Host-ud_preview='+raw;
}
assert.equal((await (await go('/api/dev-preview/status',{cookie})).json()).active,true);
assert.equal((await (await go('/api/dev-preview/status',{cookie:'__Host-ud_preview='+'a'.repeat(64)})).json()).active,false);
const privateMain=await go('/',{cookie});assert.equal(await privateMain.text(),'/index.html');assert.equal(privateMain.headers.get('Cache-Control'),'private, no-store');assert.equal(privateMain.headers.get('Vary'),'Cookie');
assert.equal(await (await go('/practice.html',{cookie})).text(),'/practice.html');
assert.equal((await (await go('/api/auth/me',{cookie})).json()).limitedAccess,true);
assert.equal((await go('/api/auth/google',{cookie,method:'POST',body:{}})).status,503);
assert.equal(await (await go('/')).text(),'/__alpha/index.html');
const token='a'.repeat(64);await go('/api/practice/'+token);await go('/api/practice/'+token,{cookie});
assert.ok(lookup.includes('practice:'+token));assert.ok(lookup.some(k=>/^beta-preview:[a-f0-9]{64}:practice:/.test(k)));
await go('/api/rooms/AAAAAA');await go('/api/rooms/AAAAAA',{cookie});assert.ok(lookup.includes('AAAAAA'));assert.ok(lookup.includes('beta-preview-room:AAAAAA'));
assert.equal((await go('/api/dev-preview/exit',{cookie,method:'POST',body:{}})).status,200);assert.equal((await (await go('/api/dev-preview/status',{cookie})).json()).active,false);
for(let i=0;i<5;i++)assert.equal((await go('/api/dev-preview/enter',{method:'POST',body:{password:'wrong'},ip:'192.0.2.2'})).status,403);
assert.equal((await go('/api/dev-preview/enter',{method:'POST',body:{password:wrongPin},ip:'192.0.2.2'})).status,429);
if(suppliedPin)assert.ok(!fs.readFileSync('public/dev-preview.js','utf8').includes(suppliedPin));
assert.match(fs.readFileSync('wrangler.toml','utf8'),/run_worker_first = true/);
console.log('Private guest preview: server authentication, public Alpha fallback, protected assets, no real accounts, isolated practice/rooms, logout and rate limit.');
