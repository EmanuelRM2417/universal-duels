import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('./public/editor/index.html',import.meta.url),'utf8');
// Run the real journal and save listener from the shipped editor with mocked KV reads.
const journal=html.slice(html.indexOf('    const catalogRequests=new Map();'),html.indexOf('    function fetchCatalogCategory(category)'));
const accept=html.slice(html.indexOf('    function acceptSavedCatalogEntry(entry){'),html.indexOf("    catalogList.addEventListener('click'",html.indexOf('    function acceptSavedCatalogEntry(entry){')));
const listener=html.slice(html.indexOf('    catalogSave.addEventListener("click", async () => {'),html.indexOf('    catalogDelete.addEventListener("click"',html.indexOf('    catalogSave.addEventListener("click", async () => {')));
let now=Date.now(), storage=new Map();
const categories=['moves','abilities','entities','items','statuses','effects','weathers','fields','scenarios','tags','tutorial'];
const entry=(category,id,name='Nuevo',timestamp=now)=>({category,id,name,description:'Prueba',definition:{power:70,rules:[]},updatedAt:new Date(timestamp).toISOString()});
let response, saves=0, refreshError=false, state;
function setup(category='moves'){
 const field=value=>({value,disabled:false});
 const ctx=vm.createContext({structuredClone, Date:class extends Date{static now(){return now;}},sessionStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},console:{warn(){}},catalogSearchIndex:new Map(),catalogEntries:[entry(category,'original','Original')],cachedCatalog:{},catalogReady:true,catalogBusy:false,catalogDirty:true,selectedCatalogId:null,catalogId:field('copia'),catalogName:field('Copia modificada'),catalogDescription:field('Prueba'),catalogDefinition:field('{}'),catalogCategory:field(category),catalogDelete:field(''),catalogDuplicate:field(''),catalogStatus:{textContent:''},catalogSearch:field('Original'),catalogFilter:field('all'),loadedDefinition:{},advancedMode:false,environmentCategories:['weathers','fields','scenarios'],catalogSave:{addEventListener:(type,fn)=>{state.save=fn;}},setCatalogDirty:v=>ctx.catalogDirty=v,setCatalogBusy:v=>ctx.catalogBusy=v,renderCatalogList:entries=>ctx.catalogEntries=entries,filterCatalog(){},generalMatch:()=>true,catalogSearchText:e=>e.name.toLowerCase(),normCatalog:s=>s.toLowerCase(),readBuilder:()=>({power:70,rules:[]}),catalogUrl:id=>'/editor-api/catalog/'+category+'/'+id,fetch:async()=>{saves++;return response;},refreshReferences:async()=>{if(refreshError)throw Error('offline');ctx.cachedCatalog[category]=ctx.mergeCatalogWrites(category,[entry(category,'original','Original')]);}});
 state={ctx};vm.runInContext(journal+accept+listener,ctx);return state;
}
for(const category of categories){
 const {ctx,save}=setup(category);const saved=entry(category,'copia','Copia modificada');response={ok:true,json:async()=>({ok:true,entry:saved})};
 await save();assert.equal(ctx.selectedCatalogId,'copia');assert.equal(ctx.catalogId.disabled,true);assert.equal(ctx.catalogDirty,false);assert.equal(ctx.catalogBusy,false);assert.equal(ctx.catalogName.value,'Copia modificada');assert.equal(ctx.catalogSearch.value,'');assert.equal(ctx.catalogEntries.find(x=>x.id==='copia').name,saved.name);assert.ok(ctx.cachedCatalog[category].some(x=>x.id==='copia'));assert.equal(ctx.catalogStatus.textContent,'Guardado en KV ✓');
 // A delayed list or page reload must not lose the confirmed copy or replace its changes.
 assert.equal(ctx.mergeCatalogWrites(category,[entry(category,'copia','Viejo',now-1000)]).find(x=>x.id==='copia').name,saved.name);
 const reloaded=setup(category).ctx;assert.ok(reloaded.mergeCatalogWrites(category,[]).some(x=>x.id==='copia'));
 const newer=entry(category,'copia','Edición posterior',now+1);assert.equal(reloaded.mergeCatalogWrites(category,[newer]).find(x=>x.id==='copia').name,newer.name);
 reloaded.rememberCatalogWrite(category,'copia',null);assert.equal(reloaded.mergeCatalogWrites(category,[saved]).some(x=>x.id==='copia'),false);
}
{
 const {ctx,save}=setup();response={ok:false,json:async()=>({error:'Definición inválida'})};await save();assert.equal(ctx.catalogName.value,'Copia modificada');assert.equal(ctx.catalogId.value,'copia');assert.equal(ctx.catalogId.disabled,false);assert.equal(ctx.catalogDirty,true);assert.match(ctx.catalogStatus.textContent,/Definición inválida/);
}
{
 const {ctx,save}=setup();response={ok:true,json:async()=>({ok:true,entry:entry('moves','copia','Copia modificada')})};refreshError=true;await save();refreshError=false;assert.equal(ctx.catalogStatus.textContent,'Guardado en KV ✓');assert.equal(ctx.catalogDirty,false);assert.equal(ctx.catalogEntries.find(e=>e.id==='copia').name,'Copia modificada');
 ctx.catalogBusy=true;const before=saves;await save();assert.equal(saves,before);
 now+=120001;assert.equal(ctx.mergeCatalogWrites('moves',[]).length,0);
}
assert.doesNotMatch(listener,/await loadCatalog\(|savedButton\.click\(/);assert.match(html,/renderCatalogList\(mergeCatalogWrites\(category,data.entries/);assert.match(html,/cachedCatalog\[cat\]=mergeCatalogWrites/);
console.log('Guardado confirmado, lista KV atrasada, recarga de pestaña, edición posterior, eliminación, validación fallida, refresco fallido y bloqueo de guardados concurrentes: OK');
