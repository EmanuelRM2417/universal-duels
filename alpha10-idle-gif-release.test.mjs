import assert from 'node:assert/strict';
import {slowGif} from './idle-gif.js';
import {releaseResources} from './release-assets.js';
const original=Uint8Array.from(Buffer.from('R0lGODlhBAAEAIEAAP8AAAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQJDAAAACwAAAAABAAEAAAICQABCBxIsCCAgAAh+QQJEgAAACwAAAAABAAEAIEA/wAAAAAAAAAAAAAICQABCBxIsCCAgAAh+QQJGQAAACwAAAAABAAEAIEAAP8AAAAAAAAAAAAICQABCBxIsCCAgAA7','base64'));
const {bytes,frames}=slowGif(original,2);
assert.equal(frames,3);
assert.equal(new TextDecoder().decode(bytes.slice(0,6)),'GIF89a');
function durations(a){const out=[];for(let i=0;i<a.length-6;i++)if(a[i]===33&&a[i+1]===249&&a[i+2]===4)out.push(a[i+4]|(a[i+5]<<8));return out;}
assert.deepEqual(durations(original),[12,18,25]);assert.deepEqual(durations(bytes),[24,36,50]);
assert.equal(bytes.length,original.length);assert.equal(bytes.at(-1),0x3b);
const diffs=[];for(let i=0;i<bytes.length;i++)if(bytes[i]!==original[i])diffs.push(i);
assert.equal(diffs.length,3,'Only the delay bytes change');
assert.throws(()=>slowGif(Uint8Array.of(1,2,3)),/GIF inválido/);
const memory=new Map([['drafts/dragon.png',new Uint8Array([1,2,3])],['idle-gifs/dragon/front.gif',bytes]]);
const env={EDITOR_SPRITES:{head:async k=>memory.has(k)?{etag:k}:null,get:async k=>memory.has(k)?{body:memory.get(k),httpMetadata:{}}:null,put:async(k,b)=>memory.set(k,b)}};
const catalog={entities:{dragon:{id:'dragon',name:'Dragón',definition:{spriteId:'dragon'}}}};
const r=await releaseResources(env,catalog,'patch-gif-a',{},[],{});
assert.equal(r.assets.idleGifs['dragon/front'],'published/patch-gif-a/idle-gifs/dragon/front.gif');
assert.equal(r.assets.idleGifs['dragon/back'],undefined);
assert.equal(r.copied,2);
assert.ok(memory.has(r.assets.idleGifs['dragon/front']));
// Deleting a GIF must not resurrect its previous published version.
memory.set('idle-gifs/disabled/dragon/front',Uint8Array.of(1));memory.delete('idle-gifs/dragon/front.gif');
const r2=await releaseResources(env,catalog,'patch-gif-b',{assets:r.assets},[],{});
assert.equal(r2.assets.idleGifs['dragon/front'],undefined);
console.log('Alpha 1.0: GIF x0.5, transparencias preservadas, vistas opcionales y borrado: OK');
