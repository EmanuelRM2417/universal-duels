import assert from 'node:assert/strict';
import {applyProgressionEvent,handleProgressionDO} from './beta-progression-store.js';
class Storage {
 data=new Map();
 async get(k){return structuredClone(this.data.get(k));}
 async transaction(fn){const copy=new Map(this.data);const result=await fn({get:async k=>structuredClone(copy.get(k)),put:async(k,v)=>copy.set(k,structuredClone(v))});this.data=copy;return result;}
}
const storage=new Storage(),now=Date.parse('2026-12-03T06:00:00Z');
const apply=(event)=>applyProgressionEvent(storage,event,{now,rng:()=>0});
const read=await handleProgressionDO({storage},new Request('https://internal/account-progression/read'),()=>{});assert.equal(read.status,200);assert.equal((await read.json()).progression.story.stage,1);
const a=await apply({eventId:'victory-1',type:'storyVictory',stage:1});assert.equal(a.duplicate,false);
const b=await apply({eventId:'victory-1',type:'storyVictory',stage:1});assert.equal(b.duplicate,true);assert.deepEqual(a.state,b.state);
await assert.rejects(apply({eventId:'victory-1',type:'storyChoice',ids:['zeus']}));
await assert.rejects(apply({eventId:'bad id',type:'storyChoice',ids:['zeus']}));
await assert.rejects(apply({eventId:'choice-1',type:'storyChoice',ids:['thor']}));
const c=await apply({eventId:'choice-1',type:'storyChoice',ids:['zeus']});assert.equal(c.state.guide,'zeus');assert.deepEqual(c.state.characters,['zeus']);
const d=await apply({eventId:'choice-2',type:'storyChoice',ids:['elemental-de-agua']});assert.equal(d.state.story.stage,2);assert.deepEqual(d.state.characters,['zeus','elemental-de-agua']);
console.log('Transactional progression and idempotency verified.');
