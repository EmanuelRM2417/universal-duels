/* Afinidades de tipos: cancelación de relaciones opuestas que relationBonus del motor. */
(function(root){'use strict';
const types=['fuego','planta','roca','hielo','rayo','metal','guerra','mente','encanto','espectro','divinidad','luz','oscuridad','viento','dragon','agua','veneno','tecnologia','agilidad','valor'];
const names={dragon:'Dragón',tecnologia:'Tecnología'};
const name=t=>names[t]||t.charAt(0).toUpperCase()+t.slice(1);
const groupOrder=['up3','up2','up1','neutral','down1','down2','down3','immune'];
const labels={up3:'↑↑↑',up2:'↑↑',up1:'↑',neutral:'Neutral',down1:'↓',down2:'↓↓',down3:'↓↓↓',immune:'Inmune'};
function evaluate(chart,attack,defenders){let n=0;if(attack==='neutral')return {immune:false,percent:0,group:'neutral'};for(const t of defenders){const r=chart?.[attack]?.[t];if(r==='inmune')return {immune:true,percent:null,group:'immune'};if(r==='eficaz')n++;else if(r==='ineficaz')n--;}const group=n>0?'up'+n:n<0?'down'+(-n):'neutral';return {immune:false,percent:n*(n>0?30:20),group};}
function groups(chart,selected,attack=null){const results=Object.fromEntries(groupOrder.map(k=>[k,[]]));for(const t of types){const r=attack===null?evaluate(chart,t,selected):evaluate(chart,attack,[t]);results[r.group].push({type:t,...r});}for(const entries of Object.values(results))entries.sort((a,b)=>(b.percent??0)-(a.percent??0)||name(a.type).localeCompare(name(b.type),'es'));return results;}
function el(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;}
function render(container,chart,selected,badge){container.replaceChildren();if(!chart||!selected.length)return;const section=(title,subtitle,entries,defensive)=>{const block=el('section','ud-aff-section');block.append(el('h3','',title),el('p','ud-aff-note',subtitle));for(const key of groupOrder){const row=el('div','ud-aff-row');row.dataset.affinity=key;const label=el('div','ud-aff-label '+(/^(?:up|down)/.test(key)?'a'+(Number(key.slice(-1))*20):key==='immune'?'a60':''),labels[key]);const detail=el('small','',key==='immune'?(defensive?'Sin daño recibido':'Sin daño infligido'):key==='neutral'?'Sin ventaja':key.startsWith('up')?(defensive?'Debilidad':'Eficaz'):(defensive?'Resistencia':'Ineficaz'));label.append(detail);const list=el('div','ud-aff-types');for(const item of entries[key]){const pill=el('span','ud-aff-type');pill.title=name(item.type)+' · '+labels[key];pill.setAttribute('aria-label',pill.title);pill.append(badge(item.type));list.append(pill);}if(!entries[key].length)list.append(el('span','ud-aff-empty','—'));row.append(label,list);block.append(row);}container.append(block);};
section('Defensa','Daño recibido de ataques de cada tipo.',groups(chart,selected),true);
for(const t of selected)section('Ataque · '+name(t),'Daño de movimientos de este tipo contra un defensor de un solo tipo.',groups(chart,selected,t),false);
}
root.UDAffinities={types,name,evaluate,groups,render};
})(globalThis);
