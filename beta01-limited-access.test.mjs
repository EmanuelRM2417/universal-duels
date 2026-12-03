import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {authRoute,authenticatedAccount,recordAccountMatch,limitedAccess} from './auth.js';
import worker from './worker.js';
const origin='https://universalduels.com',sid='a'.repeat(32),cookie='ud_session='+sid;
const db=new Map([['auth-v1:session:'+sid,JSON.stringify({id:'test-user'})],['auth-v1:account:test-user',JSON.stringify({id:'test-user',publicId:'abcd1234',name:'Jugador',tutorialComplete:true})]]);
const kv={get:async(key,type)=>type==='json'?JSON.parse(db.get(key)||'null'):db.get(key)||null,put:async(k,v)=>db.set(k,v),delete:async k=>db.delete(k)};
const env={PUBLIC_CONTENT:kv,GOOGLE_CLIENT_ID:'existing-client',UD_LIMITED_ACCESS:'true'};
const before=JSON.stringify([...db]);
const request=(path,method='GET')=>new Request(origin+path,{method,headers:{Cookie:cookie,Origin:origin,'Content-Type':'application/json'},...(method==='POST'?{body:'{}'}:{})});
assert.equal(limitedAccess(env),true);
assert.equal(limitedAccess({...env,UD_LIMITED_ACCESS:'false'}),false);
for(const [path,method] of [['google','POST'],['nick','POST'],['teams','POST'],['teams','GET'],['stats','GET'],['tutorial-complete','POST'],['logout','POST'],['unknown','GET']]){
 const response=await worker.fetch(request('/api/auth/'+path,method),env);assert.equal(response.status,503,path);assert.equal((await response.json()).code,'LIMITED_ACCESS');assert.equal(response.headers.get('Cache-Control'),'no-store');
}
let response=await worker.fetch(request('/api/auth/me'),env);assert.deepEqual(await response.json(),{ok:true,user:null,limitedAccess:true});
response=await worker.fetch(request('/api/auth/config'),env);assert.deepEqual(await response.json(),{ok:true,googleClientId:'',configured:false,limitedAccess:true});
assert.equal(await authenticatedAccount(request('/api/practice'),env),null);
assert.equal(await recordAccountMatch(env,'test-user','room:123',{kind:'salas',outcome:'win'}),false);
assert.equal(JSON.stringify([...db]),before,'no account data or session is modified');
const restored={...env,UD_LIMITED_ACCESS:'false'};
response=await authRoute(request('/api/auth/me'),restored,new URL(origin+'/api/auth/me'));assert.equal((await response.json()).user.id,'abcd1234');
// Exercise limited onboarding without running legacy tutorial or initializing Google.
const elements=new Map(),calls=[];
const el=id=>{if(!elements.has(id))elements.set(id,{hidden:true,textContent:'',disabled:false,addEventListener(){},setAttribute(){},removeAttribute(){}});return elements.get(id)};
const window={addEventListener(){},udAccountReady:a=>calls.push(['account',a]),udRejoinRoom:()=>calls.push(['rejoin']),udEnableLimitedModes:()=>calls.push(['modes']),udOpenEmbed:()=>calls.push(['tutorial'])};
vm.runInNewContext(readFileSync(new URL('./public/account-onboarding.js',import.meta.url),'utf8'),{document:{getElementById:el},window,location:{origin},localStorage:{getItem(){throw Error('not needed')},setItem(){throw Error('must not persist guest flag')}},fetch:async path=>{assert.equal(path,'/api/auth/me');return{ok:true,json:async()=>({user:null,limitedAccess:true})}},console});
for(let i=0;i<12;i++)await Promise.resolve();
assert.equal(window.udLimitedAccess,true);assert.equal(window.udAuthAllowed,true);assert.equal(el('udAuthGate').hidden,true);assert.equal(el('udTutorialOpen').hidden,true);assert.equal(el('udProfileOpen').disabled,true);assert.ok(calls.some(x=>x[0]==='modes'));assert.ok(!calls.some(x=>x[0]==='tutorial'));
assert.match(readFileSync(new URL('./wrangler.toml',import.meta.url),'utf8'),/UD_LIMITED_ACCESS\s*=\s*"true"/);
console.log('Beta 0.1: limited access blocks account API and existing sessions without altering storage; manual restoration works.');
