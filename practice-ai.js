// Universal Duels Alpha 0.4 — decision planner for private practice.
// Pure function: it receives only information the caller is allowed to reveal.
// This module does not create a practice session or persist player data.
import {normalizeMoveTarget} from './battle-engine.js';
import {hitChance,criticalChance} from './stat-math.js';

const bounded=(n,min,max)=>Math.max(min,Math.min(max,Number(n)||0));
const finite=(n,fallback=0)=>Number.isFinite(Number(n))?Number(n):fallback;
const effectiveness=(chart,moveType,targetTypes=[])=>{if(moveType==='neutral')return 0;let n=0;for(const t of targetTypes){const v=chart?.[moveType]?.[t];if(v==='inmune')return -1;if(v==='eficaz')n++;else if(v==='ineficaz')n--;}return n*(n>0?.3:.2);};
const stat=(unit,key)=>Math.max(1,finite(unit?.currentStats?.[key]??unit?.baseStats?.[key]??100,100));
function estimatedDamage(unit,target,move,chart){
  const d=move.definition||{};
  const power=bounded(d.power,0,1000);
  if(!power||target.types?.some(type=>chart?.[d.type]?.[type]==='inmune'))return 0;
  const special=String(d.category).toLowerCase()==='special';
  const attack=stat(unit,special?'specialAttack':'attack');
  const defense=stat(target,special?'specialDefense':'defense');
  const eff=effectiveness(chart,d.type,target.types);
  const stab=(unit.types||[]).includes(d.type)?0.2:0;
  const acc=hitChance(d.accuracy??100,unit,target)/100;
  const multi=d.multihit;
  const hits=multi?(bounded(multi.min??1,1,20)+bounded(multi.max??multi.min??1,1,20))/2:1;
  const chanceCrit=criticalChance(d.criticalChance??0,unit)/100;
  // Use the same 50-level damage base as the authoritative engine instead
  // of overestimating damage from the raw move power. Independent final bonuses
  // remain additive; accuracy is evaluated for this particular move.
  const raw=Math.max(1,Math.floor((2*50/5+2)*power*attack/defense/50+2));
  return Math.max(0,raw*Math.max(0,1+eff+stab+chanceCrit*0.5)*acc*hits);
}
// Bounded two-turn expected-value search. Uses only currently visible units and
// the AI's OWN available moves. Never inspects unrevealed enemy moves/abilities.
// This stays pure and requires no CPU-expensive replay of the whole combat.
export function twoTurnValue(unit,move,target,options,chart,opponents=[]){
  const first=estimatedDamage(unit,target,move,chart);
  const afterHp=Math.max(0,finite(target.hp,1)-first);
  const damageThreat=opponents.filter(e=>e?.hp>0).reduce((sum,e)=>{
    const atk=stat(e,'attack'),spa=stat(e,'specialAttack');
    // Unknown enemy moves are estimated from public attack statistics only.
    return sum+Math.max(atk,spa)*0.25;
  },0);
  const survival=bounded((finite(unit.hp,1)-damageThreat)/Math.max(1,finite(unit.maxHp,1))*2,0,1);
  const next=options.filter(m=>m&&finite(unit.cooldowns?.[m.id])<=1)
    .filter(m=>m.id!==move.id||finite(move.definition?.cooldown)<=0)
    .reduce((best,m)=>Math.max(best,estimatedDamage(unit,{...target,hp:afterHp||target.hp},m,chart)),0);
  const kill=first>=finite(target.hp,1)?Math.min(45,finite(target.maxHp,1)*0.08):0;
  // Two turns with discounted future value and chance to survive retaliation.
  return first+kill+0.7*survival*next;
}
function possibleTargets(unit,slot,side,own,opponents,kind){
  const enemies=opponents.filter(x=>x&&x.hp>0);
  const allies=own.filter(x=>x&&x.hp>0&&x.activeSlot!==slot);
  switch(kind){
    case 'self': return [{unit,side,slot}];
    case 'ally': return allies.map(x=>({unit:x,side,slot:x.activeSlot}));
    case 'single': return [...enemies.map(x=>({unit:x,side:side==='left'?'right':'left',slot:x.activeSlot})),...allies.map(x=>({unit:x,side,slot:x.activeSlot}))];
    case 'enemy_team': return enemies.length?[{unit:enemies[0],side:side==='left'?'right':'left',slot:enemies[0].activeSlot}]:[];
    case 'ally_team': return [{unit,side,slot}];
    case 'all': return enemies.length?[{unit:enemies[0],side:side==='left'?'right':'left',slot:enemies[0].activeSlot}]:[];
    default:return enemies.length?[{unit:enemies[0],side:side==='left'?'right':'left',slot:enemies[0].activeSlot}]:[];
  }
}
function scoreAction(unit,move,target,chart,level,planned){
  const d=move.definition||{},kind=normalizeMoveTarget(d);
  const damaging=finite(d.power)>0;
  if(damaging){
    const dmg=estimatedDamage(unit,target.unit,move,chart);
    let value=dmg;
    if(level==='advanced'){
      const remain=finite(target.unit.hp,1);
      if(dmg>=remain)value+=35;
      if(remain>0)value+=Math.min(20,dmg/remain*12);
      // Avoid concentrating multiple allied moves on an already expected KO.
      if(planned.get(target.unit.teamIndex)||planned.get(target.unit.id))value*=0.72;
      if(kind==='enemy_team'||kind==='all')value*=1.5;
    }
    return value;
  }
  const rules=Array.isArray(d.rules)?d.rules:[];
  const self=target.unit===unit;
  const wounded=finite(unit.maxHp)-finite(unit.hp);
  const heal=rules.some(r=>r.action?.type==='heal');
  return heal?(wounded>0?15+Math.min(40,wounded/5):2):(self?10:8)+(level==='advanced'?4:0);
}
// Consumables are selected once per side per round. The engine remains the
// authority on timing, conditions, cooldowns, legal targets and consumption.
const enemyTargets=new Set(['target','attacker','enemy_direct','enemy_inverse','enemy_team','opponent','opposite']);
function scoreItemRule(rule,unit,own,other,mode,battle,level){
 const a=rule?.action||{},type=a.type,target=rule.target||'self';
 if(rule.event==='manual_doubles'&&mode!=='doubles')return 0;
 if(Number(rule.chance)===0)return 0;
 const allies=own.filter(x=>x?.hp>0),enemies=other.filter(x=>x?.hp>0);
 const actualTarget=type==='attack'?(a.attack?.target||target):target;
 const directSlot=actualTarget==='enemy_inverse'&&mode==='doubles'?1-unit.activeSlot:unit.activeSlot;
 let targets=actualTarget==='ally_team'?allies:actualTarget==='ally'||actualTarget==='partner'?allies.filter(x=>x!==unit).slice(0,1):actualTarget==='all'?allies.filter(x=>x!==unit).concat(enemies):actualTarget==='all_active'?allies.concat(enemies):actualTarget==='enemy_team'?enemies:['enemy_direct','enemy_inverse'].includes(actualTarget)?enemies.filter(x=>x.activeSlot===directSlot):enemyTargets.has(actualTarget)?enemies.slice(0,1):[unit];
 if(!targets.length)return 0;
 if(level==='advanced'&&['manual','manual_doubles'].includes(rule.event)){
  const checks=[rule.condition||{type:'always'},...(Array.isArray(rule.conditions)?rule.conditions:[])];let pass=null;
  for(const c of checks){const checked=c.subject==='target'?enemies[0]:unit;let yes;const hp=checked?.hp/Math.max(1,checked?.maxHp||1)*100;
   switch(c.type){case 'always':yes=true;break;case 'hp_below':yes=hp<Number(c.value);break;case 'hp_above':yes=hp>Number(c.value);break;case 'hp_full':yes=hp===100;break;case 'has_status':yes=!!checked?.status&&(!c.value||checked.status.id===c.value);break;case 'has_type':yes=!!checked?.types?.includes(c.value);break;case 'in_doubles':yes=mode==='doubles';break;case 'weather_is':case 'field_is':case 'scenario_is':{const v=battle[c.type.split('_')[0]];yes=!!v&&(!c.value||v===c.value);break;}default:yes=null;}
   // Unknown dynamic conditions are evaluated by the engine, not guessed.
   if(yes===null)continue;if(c.negate)yes=!yes;pass=pass===null?yes:c.operator==='OR'?pass||yes:pass&&yes;
  }if(pass!==null&&(rule.negate?pass:!pass))return 0;
 }
 if(['effect_group','roulette'].includes(type)&&Array.isArray(a.rules)){const scores=a.rules.map(r=>scoreItemRule(r,unit,own,other,mode,battle,level));return scores.reduce((x,y)=>x+y,0)/(type==='roulette'?Math.max(1,scores.length):1);}
 const ownTarget=t=>allies.includes(t);
 const missing=t=>Math.max(0,1-t.hp/Math.max(1,t.maxHp));
 const value=finite(a.value,0),prob=rule.chance===undefined?1:bounded(rule.chance/100,0,1);
 let score=0;
 for(const t of targets){
  const friendly=ownTarget(t),wound=missing(t);
  switch(type){
   case 'heal':case 'heal_over_time':case 'heal_from_damage':case 'heal_from_received_damage':
    score+=(friendly?1:-1)*(wound<.25?0:Math.min(wound,Math.max(.1,value/100)*(type==='heal_over_time'?Math.max(1,finite(rule.duration,1)):1))*100+20*wound);break;
   case 'damage':case 'damage_from_damage':case 'attack':
    score+=(friendly?-1:1)*(type==='attack'?Math.min(55,Math.max(8,finite(a.attack?.power,20)*.5*finite(a.attack?.hits,1))):Math.min(60,Math.max(0,value)))*(1+missing(t)*.3);break;
   case 'stat_change':{
    const stage=finite(t.stages?.[a.stat]),delta=Math.max(-10,Math.min(10,stage+value))-stage;
    score+=(friendly?1:-1)*delta*9*(friendly?1-wound*.5:1);break;
   }
   case 'remove_status':score+=friendly&&t.status?45:0;break;
   case 'apply_status':score+=!friendly&&!t.status?32:0;break;
   case 'adjust_received_damage':case 'immunity':case 'survive':case 'block_status':case 'effect_immunity':
    if(friendly)score+=wound>.35?30+wound*20:8;break;
   case 'damage_multiplier':score+=friendly?25:10;break;
   case 'block_items':case 'restrict_moves':case 'suppress_abilities':case 'force_miss':case 'prevent_moving':case 'do_nothing':score+=friendly?-25:26;break;
   case 'swap_positions':case 'switch_character': // Avoid spending positional items blindly in advanced mode.
    score+=0;break;
   case 'resurrect':score+=0;break; // Active targets alone cannot prove a legal resurrection.
   default:score+=friendly?8:5;
  }
 }
 return score*prob;
}
function chooseConsumable({battle,catalog,side,level,actions,own,other,random,lastItemRound}){
 const ids=(battle.items?.[side]||[]).filter(id=>catalog.items?.[id]&&!(battle.usedItems?.[side]||[]).includes(id));
 if(!ids.length)return;
 const round=Number(battle.rounds||0)+1;
 if(level==='easy'&&(round<2||round-lastItemRound<3||random()>=.35))return;
 const candidates=[];
 for(const action of actions){
  if(action.switch!==undefined||!action.move)continue;
  const unit=own.find(u=>u?.activeSlot===action.slot);
  if(!unit||unit.hp<=0||unit.effects?.some(e=>e.id==='block_items'||e.id==='movement_locked'))continue;
  for(const id of ids){
   const rules=catalog.items[id].definition?.rules||[];
   if(!rules.some(r=>r.event!=='manual_doubles'||battle.mode==='doubles'))continue;
   const score=rules.reduce((sum,r)=>sum+scoreItemRule(r,unit,own,other,battle.mode,battle,level),0);
   // Easy does not evaluate conditions in depth, but avoids obviously harmful/wasted items.
   if(score>=(level==='advanced'?24:5))candidates.push({action,id,score});
  }
 }
 if(!candidates.length)return;
 candidates.sort((a,b)=>b.score-a.score||a.id.localeCompare(b.id));
 const chosen=level==='advanced'?candidates[0]:candidates[Math.floor(bounded(random(),0,.999999)*candidates.length)];
 chosen.action.item=chosen.id;
}
/**
 * Select legal-looking actions from a PUBLIC battle snapshot. The server must
 * still validate the resulting actions, including hidden rules and cooldowns.
 * `random` is injected for deterministic tests; never pass secret opponent data.
 */
export function choosePracticeActions({battle,catalog,chart={},side='right',difficulty='easy',random=Math.random,lastItemRound=-Infinity}){
  if(!battle||!catalog?.moves||!catalog?.entities)throw Error('Práctica: batalla o catálogo inválido.');
  if(!['left','right'].includes(side))throw Error('Práctica: lado inválido.');
  const level=difficulty==='advanced'?'advanced':'easy';
  const own=battle[side+'Active']||[],other=battle[(side==='left'?'right':'left')+'Active']||[];
  const planned=new Map(),actions=[];
  const reserves=(battle[side+'Team']||[]).filter(u=>u?.hp>0&&!(battle[side+'ActiveIndexes']||[]).includes(u.teamIndex));
  const reservedSwitches=new Set();
  // Evaluate a voluntary switch using only currently visible opposing units
  // and the known types/base statistics of our own reserves.
  function switchCandidate(unit){
    if(level!=='advanced'||!reserves.length||!other.some(e=>e?.hp>0))return null;
    const danger=Math.min(1,finite(unit.hp)/Math.max(1,finite(unit.maxHp,1)));
    if(danger>0.32)return null;
    const enemies=other.filter(e=>e?.hp>0);
    const threats=enemies.map(e=>{
      const defs=catalog.entities[e.id]?.definition||{};
      // Do not access the opponent's unrevealed move list or abilities.
      return {types:e.types||defs.types||[],attack:finite(e.currentStats?.attack??e.baseStats?.attack,100)};
    });
    const options=reserves.filter(r=>!reservedSwitches.has(r.teamIndex)).map(r=>{
      const own=catalog.entities[r.id]?.definition||{};
      const types=r.types||own.types||[];
      const hp=finite(r.hp)/Math.max(1,finite(r.maxHp,own.hp||1));
      const defensiveTypes=threats.reduce((score,t)=>score+t.types.reduce((v,type)=>v+effectiveness(chart,type,types),0),0);
      return {r,score:hp*100-defensiveTypes*20+finite(own.defense,100)*0.03};
    }).sort((a,b)=>b.score-a.score);
    const best=options[0];
    if(!best||best.score<45)return null;
    return best.r.teamIndex;
  }

  for(const unit of own){
    if(!unit||unit.hp<=0)continue;
    const slot=Number(unit.activeSlot);
    if(battle.story&&unit.effects?.some(e=>e.id==='movement_locked')){actions.push({slot,idle:true});continue;}
    const entry=catalog.entities[unit.id];
    if(!entry)throw Error('Práctica: entidad no publicada.');
    const replacement=switchCandidate(unit);
    if(replacement!==null){
      reservedSwitches.add(replacement);
      actions.push({slot,switch:replacement});
      continue;
    }
    const moves=[...(entry.definition.moveIds||[]),entry.definition.uniqueMoveId].filter(Boolean)
      .map(id=>catalog.moves[id]).filter(m=>m&&!(finite(unit.cooldowns?.[m.id])>0));
    const candidates=[];
    for(const move of moves){
      const kind=normalizeMoveTarget(move.definition);
      for(const target of possibleTargets(unit,slot,side,own,other,kind)){
        // Attack moves may not deliberately target allies.
        if(finite(move.definition.power)>0&&target.side===side&&target.unit!==unit)continue;
        if(kind==='single'&&finite(move.definition.power)>0&&target.unit===unit)continue;
        const score=scoreAction(unit,move,target,chart,level,planned)
          +(level==='advanced'&&finite(move.definition.power)>0
            ?0.30*(twoTurnValue(unit,move,target.unit,moves,chart,other)-estimatedDamage(unit,target.unit,move,chart)):0);
        candidates.push({move,target,score});
      }
    }
    if(!candidates.length){if(battle.story){actions.push({slot,idle:true});continue;}throw Error('Práctica: personaje sin acciones legales disponibles.');}
    candidates.sort((a,b)=>b.score-a.score||a.move.id.localeCompare(b.move.id));
    const rng=bounded(random(),0,0.999999);
    // Easy plays varied moves; advanced strongly prefers the top-ranked set.
    const pool=level==='easy'?candidates:candidates.filter(c=>c.score>=candidates[0].score*0.85);
    const chosen=pool[Math.floor(rng*pool.length)];
    if(!chosen)throw Error('Práctica: no se pudo escoger movimiento.');
    const action={slot,move:chosen.move.id};
    if(battle.mode==='doubles'&&normalizeMoveTarget(chosen.move.definition)==='single'){
      action.target={side:chosen.target.side,slot:chosen.target.slot};
    }
    actions.push(action);
    planned.set(chosen.target.unit.teamIndex,(planned.get(chosen.target.unit.teamIndex)||0)+1);
  }
  if(!actions.length)throw Error('Práctica: no hay personajes activos capaces de actuar.');
  chooseConsumable({battle,catalog,side,level,actions,own,other,random,lastItemRound});
  if(battle.mode==='doubles')return{actions};
  if(battle.story&&actions[0].idle)return {idle:true};
  return actions[0].switch!==undefined?{switch:actions[0].switch}:{move:actions[0].move,...(actions[0].item?{item:actions[0].item}:{})};
}
