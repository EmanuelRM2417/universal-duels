/* Combobox incorporado únicamente a selectores largos de mecánicas.
   El select original conserva su valor y todos sus listeners de validación. */
(()=>{
 const fold=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es');
 const KEY='event,conditionType,actionType';
 const isMechanicSelect=s=>s?.tagName==='SELECT' && (
   ['event','conditionType','actionType'].includes(s.dataset.ruleKey)||
   s.dataset.conditionPart==='type'||
   ['type','timing'].includes(s.dataset.envKey)
 );
 let opened=null;
 const close=()=>{if(opened){opened.menu.hidden=true;opened.root.classList.remove('ud-mechanic-combo-open');opened=null;}};
 function install(select){
  if(!isMechanicSelect(select)||select.dataset.udMechanicCombobox)return;
  select.dataset.udMechanicCombobox='1';
  const root=document.createElement('span');root.className='ud-mechanic-combo';
  select.before(root);root.append(select);
  select.classList.add('ud-mechanic-combo-source');select.tabIndex=-1;
  const input=document.createElement('input');input.type='search';input.autocomplete='off';input.spellcheck=false;input.className='ud-mechanic-combo-input';input.setAttribute('aria-label','Buscar y seleccionar '+(select.closest('label')?.firstChild?.textContent||'opción'));input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-expanded','false');
  const menu=document.createElement('span');menu.className='ud-mechanic-combo-list';menu.hidden=true;menu.setAttribute('role','listbox');
  root.append(input,menu);
  const optionText=()=>select.selectedOptions?.[0]?.textContent?.trim()||'';
  const sync=()=>{input.value=optionText();input.placeholder=optionText()||'Buscar opción';};
  select.addEventListener('change',sync);
  function options(){return [...select.options].filter(o=>!o.disabled && !o.parentElement?.disabled).map(o=>({value:o.value,label:o.textContent.trim()}));}
  function render(term=''){
   const list=options().filter(o=>!term||fold(o.label).includes(fold(term))||fold(o.value).includes(fold(term)));
   menu.replaceChildren();
   for(const item of list){const b=document.createElement('button');b.type='button';b.setAttribute('role','option');b.setAttribute('aria-selected',String(select.value===item.value));b.textContent=item.label;b.dataset.value=item.value;b.onclick=()=>choose(item.value);menu.append(b);}
   if(!list.length){const p=document.createElement('span');p.className='ud-mechanic-combo-no-results';p.textContent='Sin resultados';menu.append(p);}
  }
  function show(term=''){
   if(opened?.root!==root)close();opened={root,menu,input,select};menu.hidden=false;root.classList.add('ud-mechanic-combo-open');input.setAttribute('aria-expanded','true');render(term);
  }
  function hide(){if(opened?.root===root)close();input.setAttribute('aria-expanded','false');sync();}
  function choose(value){select.value=value;select.dispatchEvent(new Event('input',{bubbles:true}));select.dispatchEvent(new Event('change',{bubbles:true}));hide();input.focus();}
  input.addEventListener('focus',()=>{input.select();show();});
  input.addEventListener('input',()=>show(input.value));
  input.addEventListener('keydown',e=>{
   if(e.key==='Escape'){hide();e.stopPropagation();return;}
   if(e.key==='ArrowDown'){e.preventDefault();if(menu.hidden)show();menu.querySelector('button')?.focus();}
   if(e.key==='Enter'){if(!menu.hidden){e.preventDefault();menu.querySelector('button')?.click();}}
  });
  menu.addEventListener('keydown',e=>{
   const choices=[...menu.querySelectorAll('button')],i=choices.indexOf(document.activeElement);
   if(e.key==='Escape'){hide();input.focus();}
   if(e.key==='ArrowDown'){e.preventDefault();choices[Math.min(i+1,choices.length-1)]?.focus();}
   if(e.key==='ArrowUp'){e.preventDefault();if(i===0)input.focus();else choices[i-1]?.focus();}
  });
  root.addEventListener('focusout',e=>{if(!root.contains(e.relatedTarget))setTimeout(()=>{if(!root.contains(document.activeElement))hide();},0);});
  sync();
 }
 function scan(node){if(node.nodeType!==1)return;if(node.matches?.('select'))install(node);node.querySelectorAll?.('select').forEach(install);}
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',()=>scan(document.body));else scan(document.body);
 new MutationObserver(records=>{for(const record of records)for(const node of record.addedNodes)scan(node);}).observe(document.documentElement,{childList:true,subtree:true});
 document.addEventListener('pointerdown',e=>{if(opened&&!opened.root.contains(e.target))close();});
})();
