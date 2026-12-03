// Validación de configuración, no balance automático. No muta el contenido.
export const EVENTS = ['on_enter','on_death','on_enemy_ko','on_survive','turn_start','turn_end','round_end','on_attack','on_hit','on_miss','on_damage_taken','on_receive_attack','on_dodge','on_ally_ko','manual','manual_doubles','on_status','on_condition','on_status_applied'];
export const CONDITIONS = ['always','hp_below','hp_above','hp_full','weather_is','field_is','scenario_is','has_status','enemy_defeated','has_type','was_hit_by_type','received_move_type','received_move_category','used_move_type','used_move_category','stat_below','streak_count','in_doubles','going_to_switch','first_turn_in_field'];
export const TARGETS = ['self','target','attacker','ally','ally_team','enemy_team','all','all_active','enemy_direct','enemy_inverse'];
export const ACTIONS = ['damage','heal','resurrect','stat_change','clear_stat_changes','block_stat_changes','apply_status','remove_status','apply_effect','remove_effect','set_weather','set_field','set_scenario','environment_immunity','prevent_environment','suppress_abilities','restrict_moves','modify_active_cooldowns','cooldown_on_use','heal_from_damage','damage_from_damage','heal_from_received_damage','damage_from_received_damage','immunity','damage_multiplier','adjust_received_damage','switch_character','survive','modify_move_power','modify_move_accuracy','modify_move_critical','final_damage','block_status','effect_immunity','force_miss','do_nothing','attack','block_items','swap_positions','heal_over_time','move_first','move_last','roulette','effect_group','prevent_moving'];
const TYPES = ['fuego','planta','roca','hielo','rayo','metal','guerra','mente','encanto','espectro','divinidad','luz','oscuridad','viento','dragon','agua','veneno','tecnologia','agilidad','valor'];
const ATTACK_TYPES=[...TYPES,'neutral'];
const STATS = ['attack','defense','specialAttack','specialDefense','speed','accuracy','evasion','criticalChance'];
const ENV_CATS=['weathers','fields','scenarios'];
const ENV_ACTIONS=['damage_percent','heal_percent','stat_change','critical_change','remove_status','block_status','cooldown_change','cooldown_on_use','immunity','restrict_moves','final_damage'];
const ENV_TIMINGS=['continuous','turn_start','turn_end','round_end'];
const slug = v => typeof v === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(v) && v.length <= 60;
const numeric = v => typeof v === 'number' && Number.isFinite(v);
const within = (v,a,b) => numeric(v) && v>=a && v<=b;
function fail(message){throw Error(message);}
function condition(c, prefix){
 if(!c || !CONDITIONS.includes(c.type)) fail(prefix+': condición desconocida o sin seleccionar.');
 if(c.type==='always') {if(c.value!==''&&c.value!==null&&c.value!==undefined) fail(prefix+': «Siempre» no lleva valor.');return;}
 if(['hp_below','hp_above'].includes(c.type) && !(c.value!=='' && within(Number(c.value),0,100))) fail(prefix+': el porcentaje de PS debe ser 0–100.');
 if(c.type==='streak_count'){
  if(!/^(hit|hitAnyTurn|use|streakHits):\d{1,5}:(\d{1,5})?$/.test(String(c.value||'')))fail(prefix+': racha necesita modo:mínimo:máximo (máximo opcional).');
  const [mode,min,max]=c.value.split(':');if(Number(min)>9999||(max!==''&&(Number(max)>9999||Number(max)<Number(min))))fail(prefix+': rango mínimo/máximo de racha inválido.');
 }
 if(c.type==='stat_below' && !(c.value!=='' && within(Number(c.value),0,10000))) fail(prefix+': la Velocidad límite debe ser un número válido.');
 if(['weather_is','field_is','scenario_is','has_status'].includes(c.type) && c.value!=='' && c.value!==null && c.value!==undefined && !slug(c.value)) fail(prefix+': se necesita un ID válido.');
 if(['has_type','was_hit_by_type','received_move_type'].includes(c.type) && !TYPES.includes(c.value)) fail(prefix+': tipo desconocido.');
 if(c.type==='used_move_type' && !ATTACK_TYPES.includes(c.value)) fail(prefix+': tipo del ataque usado inválido.');
 if(c.type==='used_move_category' && !['physical','special','status'].includes(c.value)) fail(prefix+': clase del ataque usado inválida.');
 if(c.type==='received_move_category' && !['physical','special','status'].includes(c.value)) fail(prefix+': clase del movimiento recibido inválida.');
}
export function validateRules(definition,category,depth=0){
 if(depth>5)fail("Los grupos de efectos tienen un máximo de 5 niveles anidados.");
 if(!Array.isArray(definition.rules)) fail('La lista de reglas debe ser una lista (puede estar vacía).');
 if(definition.rules.length>100) fail('Máximo 100 reglas por elemento.');
 for(const [i,r] of definition.rules.entries()){
  const at=`Regla ${i+1}`;
  if(!EVENTS.includes(r.event)) fail(at+': elegí un evento admitido.');
  // Los consumibles utilizan eventos posteriores al consumo, incluidos eventos diferidos.
  if(category==='moves' && !['manual','manual_doubles','on_attack','on_hit','on_miss','on_survive','on_enemy_ko'].includes(r.event)) fail(at+': un movimiento admite «Al usar», «Al usar en Doubles», «Al atacar» o «Al acertar».');
  if(category==='effects' && r.event!=='manual') fail(at+': un efecto reutilizable solo admite el evento manual en este laboratorio.');
  if(['entities',...ENV_CATS].includes(category)) fail(at+': esta categoría no usa reglas propias.');
  if(category==='statuses' && ['manual','manual_doubles','on_survive'].includes(r.event)) fail(at+': ese evento no corresponde a un estado alterado.');
  condition(r.condition,at);
  if(!Array.isArray(r.conditions)) fail(at+': las condiciones adicionales deben ser una lista.');
  if(r.conditions.length>20) fail(at+': máximo 20 condiciones adicionales.');
  for(const [j,c] of r.conditions.entries()){
    condition(c,at+' / condición '+(j+2));
    if(!['AND','OR'].includes(c.operator)) fail(at+': operador debe ser Y u O.');
    if(typeof c.negate!=='boolean') fail(at+': «NO» debe ser sí o no.');
  }
  if(r.receivedAttackFilter!==undefined){
   if(r.event!=='on_receive_attack')fail(at+': filtro de ataque recibido solo válido en «Al recibir ataque».');
   const f=r.receivedAttackFilter;
   if(!f||!['all','include','exclude'].includes(f.mode)||!['both','physical','special'].includes(f.category)||!Array.isArray(f.types)||new Set(f.types).size!==f.types.length||f.types.some(t=>!TYPES.includes(t)))fail(at+': filtro del ataque recibido inválido.');
   if(f.mode!=='all'&&!f.types.length)fail(at+': seleccioná al menos un tipo de ataque para incluir o excluir.');
   if(f.mode==='all'&&f.types.length)fail(at+': con «Todos» no deben seleccionarse tipos.');
  }
  if(r.persistOnSwitch!==undefined&&typeof r.persistOnSwitch!=='boolean')fail(at+': persistencia al salir debe ser sí o no.');
  if(!TARGETS.includes(r.target)) fail(at+': objetivo no implementado.');
  if(!r.action || !ACTIONS.includes(r.action.type)) fail(at+': acción no implementada.');
  if(r.streakEffectMode!==undefined&&!['normal','per_turn'].includes(r.streakEffectMode))fail(at+': modo de racha no válido.');
  if(!within(r.chance,0,100)) fail(at+': probabilidad obligatoria de 0 a 100 %.');
  if(!Number.isInteger(r.duration)||r.duration<0||r.duration>9999) fail(at+': duración entera obligatoria de 0 a 9999.');
  if(r.delayTurns!==undefined&&(!Number.isInteger(r.delayTurns)||r.delayTurns<0||r.delayTurns>9999))fail(at+': Retrasar debe indicar un número entero de 0 a 9999 turnos.');
  if(!Number.isInteger(r.limit)||r.limit<0||r.limit>9999) fail(at+': límite entero obligatorio de 0 a 9999.');
  const a=r.action, v=a.value;
  if(a.type==='prevent_moving'&&(r.target!=='self'||r.duration<1))fail(at+': Impedir moverse es una configuración del usuario y requiere duración positiva y objetivo Usuario.');
  if(a.type==='roulette'||a.type==='effect_group'){
    if(!Array.isArray(a.rules)||a.rules.length<1||a.rules.length>20)fail(at+': Ruleta/Grupo requiere de 1 a 20 efectos configurados.');
    for(const sub of a.rules)if(sub.event!=='manual')fail(at+': los efectos internos heredan el momento de activación del grupo y deben ser manuales.');
    validateRules({rules:a.rules},'moves',depth+1);
  }
  if(['damage','heal','resurrect'].includes(a.type) && !(v!==''&&within(Number(v),0,100))) fail(at+': el porcentaje debe estar entre 0 y 100.');
  if(['heal_from_damage','damage_from_damage','heal_from_received_damage','damage_from_received_damage'].includes(a.type) && !(v!==''&&within(Number(v),0,1000))) fail(at+': el porcentaje del daño infligido debe estar entre 0 y 1000.');
  if(a.type==='modify_move_power'&&['perStack','perRound'].some(k=>a[k]!==undefined&&(!Number.isFinite(Number(a[k]))||Math.abs(Number(a[k]))>5000)))fail(at+': incremento de racha por acumulación o ronda debe estar entre -5000 y 5000.');
 if(a.type==='damage_multiplier' && !(v!==''&&within(Number(v),0,500))) fail(at+': el valor de ajuste del daño final (100 = neutro) debe estar entre 0 y 500 %.');
  if(a.type==='adjust_received_damage'){
    if(!(v!==''&&within(Number(v),0,500)))fail(at+': ajustar daño recibido requiere porcentaje entre 0 y 500 (100 = normal).');
    if(!['all','physical','special'].includes(a.damageClass||'all'))fail(at+': clase de ataque recibido inválida.');
    const f=a.typeFilter||{mode:'all',types:[]};
    if(!['all','include','exclude'].includes(f.mode)||!Array.isArray(f.types)||new Set(f.types).size!==f.types.length||f.types.some(t=>!ATTACK_TYPES.includes(t)))fail(at+': filtro de tipos de ataque recibido inválido.');
    if(f.mode!=='all'&&!f.types.length)fail(at+': seleccioná tipos ofensivos.');
    if(a.targetingFilter!==undefined&&(!Array.isArray(a.targetingFilter)||new Set(a.targetingFilter).size!==a.targetingFilter.length||a.targetingFilter.some(t=>![...TARGETS,'single'].includes(t))))fail(at+': tipo de objetivo del ataque recibido inválido.');
  }
  if(a.type==='restrict_moves'){if(!['all','last_used'].includes(a.moveScope||'all'))fail(at+': selección de movimiento inválida.');for(const [values,allowed,label] of [[a.categories,['physical','special','status'],'clases'],[a.types,TYPES,'tipos']])if(values!==undefined&&(!Array.isArray(values)||new Set(values).size!==values.length||values.some(x=>!allowed.includes(x))))fail(at+': restricción de '+label+' inválida.');}
  if(a.type==='swap_positions'&&!['ally_team','enemy_team'].includes(r.target))fail(at+': Cambiar posiciones admite equipo aliado o equipo rival.');
  if(a.type==='heal_over_time'&&!(v!==''&&within(Number(v),0,100)||false))fail(at+': regeneración: 0–100 % de PS.');
  if(a.type==='block_items'&&r.duration<1)fail(at+': el bloqueo de objetos necesita duración positiva.');
  if(a.type==='switch_character' && !['manual','random'].includes(a.switchMode)) fail(at+': Cambio de personaje requiere modo manual o aleatorio.');
  if(a.type==='stat_change' && (!STATS.includes(a.stat)||!(v!==''&&Number.isInteger(Number(v))&&Number(v)>=-10&&Number(v)<=10))) fail(at+': elegí estadística y cambio entero entre −10 y +10 niveles.');
  if(['clear_stat_changes','block_stat_changes'].includes(a.type)){
   if(a.stats!==undefined&&(!Array.isArray(a.stats)||new Set(a.stats).size!==a.stats.length||a.stats.some(x=>!STATS.includes(x))))fail(at+': lista de estadísticas inválida.');
   if(a.direction!==undefined&&!['both','up','down'].includes(a.direction))fail(at+': elegí subidas, bajadas o ambas.');
  }
  if(['apply_status','apply_effect','remove_effect','set_weather','set_field','set_scenario'].includes(a.type)&&!slug(v)) fail(at+': la acción necesita un ID válido.');
  if(['environment_immunity','prevent_environment'].includes(a.type) && !['weathers','fields','scenarios','all'].includes(v))fail(at+': inmunidad debe indicar clima, campo, escenario o todos.');
  if(['modify_active_cooldowns','cooldown_on_use'].includes(a.type)&&(!Number.isInteger(Number(v))||Number(v)<-50||Number(v)>50))fail(at+': el cambio de cooldown debe ser un entero entre −50 y +50 turnos.');
  if(a.type==='immunity'){if(!['all','physical','special'].includes(a.damageClass||'all'))fail(at+': inmunidad requiere clase válida.');const f=a.typeFilter||{mode:'all',types:[]};if(!['all','include','exclude'].includes(f.mode)||!Array.isArray(f.types)||f.types.some(t=>!TYPES.includes(t)))fail(at+': filtro de inmunidad inválido.');if(a.targetingFilter!==undefined&&(!Array.isArray(a.targetingFilter)||new Set(a.targetingFilter).size!==a.targetingFilter.length||a.targetingFilter.some(t=>!TARGETS.includes(t))))fail(at+': selección de objetivo del ataque inválida.');}
  if(a.type==='attack'){
   const p=a.attack;
   if(!p||!ATTACK_TYPES.includes(p.type)||!['physical','special'].includes(p.category)||!within(p.power,1,500)||!within(p.accuracy,0,100)||!within(p.criticalChance,0,50)||!TARGETS.includes(p.target)||!within(p.chance??100,0,100)||(p.hits!==undefined&&(!Number.isInteger(p.hits)||p.hits<1||p.hits>20))||(p.interactions!==undefined&&(!p.interactions||typeof p.interactions!=='object'||Object.values(p.interactions).some(v=>typeof v!=='boolean')))||typeof p.animate!=='boolean'||(p.narratorMessage!==undefined&&(typeof p.narratorMessage!=='string'||p.narratorMessage.length>240||/[<>\x00-\x1f]/.test(p.narratorMessage)))||!Array.isArray(p.rules)||p.rules.length>12)fail(at+': configurá tipo, clase, potencia, precisión, crítico, objetivo, animación, probabilidad y un máximo de 12 efectos del impacto adicional.');
   for(const nested of p.rules)if(!['manual','on_attack','on_hit','on_miss'].includes(nested.event)||nested.action?.type==='attack')fail(at+': los efectos propios permiten Al usar, Al atacar, Al acertar y Al fallar, pero no ataques anidados.');
   validateRules({rules:p.rules},'moves');
  }
  if(a.type==='apply_effect' && category==='effects' && r.duration!==0) fail(at+': la duración de un efecto reutilizable manual no está implementada; elegí 0.');
  if(['set_weather','set_field','set_scenario'].includes(a.type) && r.target==='all_active') fail(at+': el clima/campo es global, no admite «ambas entidades» como objetivo.');
  if(r.event==='manual' && category==='abilities') fail(at+': el evento manual no se ejecuta automáticamente en habilidades; usá un evento de habilidad.');
 }
}
export function validateDefinition(category,d){
 if(!d || typeof d!=='object'||Array.isArray(d)) fail('Definición inválida.');
 if(category==='tutorial'){if(typeof d.text!=='string'||d.text.length>12000)fail('Tutorial: se requiere un texto de máximo 12000 caracteres.');if(d.imageId!==undefined&&d.imageId!==''&&!slug(d.imageId))fail('Tutorial: ID de imagen inválido.');return;}
 if(category==='tags'){if(!Array.isArray(d.entityIds)||d.entityIds.length>1000||new Set(d.entityIds).size!==d.entityIds.length||d.entityIds.some(id=>!slug(id)))fail('Etiquetas: personajes inválidos o repetidos.');return;}
 if(category==='moves'){
  if(!ATTACK_TYPES.includes(d.type)||!['physical','special','status'].includes(d.category)||!['global','unique'].includes(d.kind)) fail('Ataque: elegí clase, tipo y categoría.');
  const target=d.targeting||'single';
  if(!['self','ally_team','enemy_team','single','ally','all','all_active','enemy_direct','enemy_inverse'].includes(target))fail('Ataque: objetivo desconocido.');
  if(['physical','special'].includes(d.category)&&!['enemy_team','single','all','all_active','enemy_direct','enemy_inverse'].includes(target))fail('Ataque físico/especial: objetivo debe ser Un objetivo, Equipo contrario o Todos.');
  if(!within(d.power,0,500)||!within(d.accuracy,0,100)||!within(d.criticalChance,0,50)||!Number.isInteger(d.priority)||d.priority< -5||d.priority>5||!Number.isInteger(d.cooldown??0)||(d.cooldown??0)<0||(d.cooldown??0)>50) fail('Ataque: potencia 0–500, precisión 0–100, crítico 0–50, prioridad −5 a +5 y cooldown 0–50.');
 }
 if(category==='items'){
  if(!['start','priority','end','last'].includes(d.timing||'priority'))fail('Consumible: momento de ejecución inválido.');
  if(!Number.isInteger(d.priority??0)||(d.priority??0)<-5||(d.priority??0)>5)fail('Consumible: prioridad debe ser un entero entre −5 y +5.');
  if(d.spriteId!==undefined&&d.spriteId!==''&&!slug(d.spriteId))fail('Consumible: ID de sprite PNG inválido.');
  // El mensaje del objeto está fijado por el motor; ignorar borradores antiguos que tenían texto editable.
  if(!Array.isArray(d.rules)||!d.rules.length)fail('Consumible: agregá al menos una regla Al usar.');
 }
 if(category==='abilities'&&!['global','unique'].includes(d.kind)) fail('Habilidad: elegí global o exclusiva.');
 if(category==='moves'&&d.multihit){const x=d.multihit;
  if(!Number.isInteger(x.min)||!Number.isInteger(x.max)||x.min<1||x.max<x.min||x.max>20||!['each','chain'].includes(x.effects||'each'))fail('Multigolpe: mínimo, máximo o efectos inválidos.');
 }
 if(category==='moves'&&d.streak?.enabled){if(d.streak.countUnit!==undefined&&(!d.multihit||!['hit','chain'].includes(d.streak.countUnit)))fail('La racha por golpe o por cadena requiere un movimiento de cadena válido.');}
 if(category==='abilities'&&d.survive){const x=d.survive;
   if(!within(Number(x.chance??100),0,100)||!Number.isInteger(Number(x.limit??0))||Number(x.limit??0)<0||!within(Number(x.hpPercent??1),0,100)||!within(Number(x.priority??0),-5,5))fail('Sobrevivir: probabilidad, usos, PS y prioridad inválidos.');
   if(x.fixedHp!==undefined&&(!Number.isInteger(Number(x.fixedHp))||Number(x.fixedHp)<1||Number(x.fixedHp)>500))fail('Sobrevivir: PS fijos inválidos.');
   if(x.sources!==undefined&&(!Array.isArray(x.sources)||x.sources.some(v=>!['move','effect','environment'].includes(v))))fail('Sobrevivir: fuente de daño inválida.');
   if(x.limitScope!==undefined&&!['battle','entry','unlimited'].includes(x.limitScope))fail('Sobrevivir: el límite debe ser por entrada, por batalla o ilimitado.');
 }
 if(category==='abilities'&&d.consecutiveAttack){const x=d.consecutiveAttack;
   if(x.conditionMode!==undefined&&!['hit','hitAnyTurn','use'].includes(x.conditionMode))fail('Carga: la condición debe ser acertar o usar golpes consecutivamente.');
   if(!within(Number(x.damagePerStack??10),0,1000)||!Number.isInteger(Number(x.speedStages??1))||Number(x.speedStages??1)<0||Number(x.speedStages??1)>10)fail('Carga: incremento de daño o Velocidad inválidos.');
 }
 if(['entities','moves','abilities'].includes(category) && (d.tags!==undefined && (!Array.isArray(d.tags)||d.tags.some(x=>typeof x!=='string'||!x.trim()||x.length>40)))) fail('Etiquetas: usá una lista de textos de hasta 40 caracteres.');
 if(category==='entities'){
  if(!Array.isArray(d.types)||d.types.length<1||d.types.length>3||new Set(d.types).size!==d.types.length||d.types.some(t=>!TYPES.includes(t)))fail('Entidad: elegí 1–3 tipos distintos.');
  for(const k of ['hp','attack','defense','specialAttack','specialDefense','speed']){const max=k==='hp'?1000:200;if(!Number.isInteger(d[k])||d[k]<0||d[k]>max)fail('Entidad: estadística inválida '+k+'.');} if(['attack','defense','specialAttack','specialDefense','speed'].reduce((a,k)=>a+d[k],0)>1000)fail('Entidad: las cinco estadísticas base no pueden superar 1000 en total.');
  if(!Array.isArray(d.moveIds)||d.moveIds.length!==3||new Set([...d.moveIds,d.uniqueMoveId]).size!==4||![...d.moveIds,d.uniqueMoveId,d.globalAbilityId,d.uniqueAbilityId].every(slug))fail('Entidad: tres ataques globales, uno exclusivo y dos habilidades con IDs válidos.');
  if(d.spriteId&&!slug(d.spriteId))fail('Entidad: sprite ID inválido.');
  if(d.idleGifSpeed!==undefined&&(!within(d.idleGifSpeed,0.1,4)))fail('Entidad: velocidad del GIF entre ×0.1 y ×4.');
 }
 if(category==='statuses'){if(!Number.isInteger(d.duration))fail('Estado: duración entera obligatoria.');const f=d.typeFilter||{mode:'all',types:[]};if(!['all','include','exclude'].includes(f.mode)||!Array.isArray(f.types)||f.types.some(t=>!TYPES.includes(t)))fail('Estado: filtro de tipos inválido.');if(f.mode!=='all'&&!f.types.length)fail('Estado: seleccioná al menos un tipo para incluir/excluir.');if(f.mode==='all'&&f.types.length)fail('Estado: Todos no lleva tipos seleccionados.');if(d.visualColor!==undefined&&!/^#[0-9a-f]{6}$/i.test(d.visualColor))fail('Estado: color visual debe ser hexadecimal #RRGGBB.');if(d.visualOpacity!==undefined&&!within(d.visualOpacity,0,100))fail('Estado: opacidad visual debe estar entre 0 y 100 %.');}
 if(ENV_CATS.includes(category)){
  if(d.duration!==5)fail('Climas, campos y escenarios duran exactamente 5 rondas.');
  if(!Array.isArray(d.fieldEffects)||d.fieldEffects.length>100)fail('Efectos de entorno: se requiere una lista de hasta 100.');
  if(Array.isArray(d.rules)&&d.rules.length)fail('Los entornos no llevan reglas de activación: usá efectos de entorno.');
  for(const [i,e] of d.fieldEffects.entries()){
   const at='Efecto '+(i+1);
   if(!ENV_ACTIONS.includes(e.type))fail(at+': operación no admitida.');
   if(!within(e.chance,0,100))fail(at+': probabilidad entre 0 y 100 %.');
   if(!ENV_TIMINGS.includes(e.timing))fail(at+': elegí un momento de activación válido.');
   if(['cooldown_on_use','immunity','restrict_moves'].includes(e.type)&&e.timing!=='continuous')fail(at+': este efecto debe permanecer en «Continuo mientras el entorno esté activo».');
   if(!['all','include','exclude'].includes(e.filter))fail(at+': elegí filtro de tipos.');
   if(!Array.isArray(e.types)||new Set(e.types).size!==e.types.length||e.types.some(t=>!TYPES.includes(t)))fail(at+': tipos inválidos o repetidos.');
   if(e.filter!=='all'&&!e.types.length)fail(at+': seleccioná al menos un tipo.');
   if(e.filter==='all'&&e.types.length)fail(at+': «Todos» no lleva selección de tipos.');
   if(['damage_percent','heal_percent'].includes(e.type)&&!within(e.value,0,100))fail(at+': porcentaje de PS entre 0 y 100.');
   if(e.type==='stat_change'&&(!STATS.includes(e.stat)||!Number.isInteger(e.value)||e.value< -10||e.value>10))fail(at+': estadística y niveles enteros entre −10 y +10.');
   if(e.type==='critical_change'&&(!Number.isInteger(e.value)||e.value< -10||e.value>10))fail(at+': crítico entre −10 y +10 niveles.');
   if(['remove_status','block_status'].includes(e.type)&&e.value!==undefined)fail(at+': esta acción no lleva valor.');
   if(e.type==='restrict_moves'){if(!['all','last_used'].includes(e.moveScope||'all'))fail(at+': selección de movimiento inválida.');for(const [values,allowed,label] of [[e.categories||[],['physical','special','status'],'clases'],[e.moveTypes||[],TYPES,'tipos']])if(!Array.isArray(values)||new Set(values).size!==values.length||values.some(x=>!allowed.includes(x)))fail(at+': restricción de '+label+' inválida.');}
   if(e.type==='immunity'){if(!['all','physical','special'].includes(e.damageClass||'all'))fail(at+': inmunidad requiere Todos, Físico o Especial.');const q=e.immunityTypeFilter||{mode:'all',types:[]};if(!['all','include','exclude'].includes(q.mode)||!Array.isArray(q.types)||q.types.some(t=>!TYPES.includes(t)))fail(at+': filtro de tipos de ataque inválido.');if(e.targetingFilter!==undefined&&(!Array.isArray(e.targetingFilter)||new Set(e.targetingFilter).size!==e.targetingFilter.length||e.targetingFilter.some(t=>!TARGETS.includes(t))))fail(at+': objetivos de inmunidad inválidos.');}
   if(['cooldown_change','cooldown_on_use'].includes(e.type)&&(!Number.isInteger(e.value)||e.value<-50||e.value>50))fail(at+': el cambio de cooldown debe ser un entero entre −50 y +50 turnos.');
   if(['damage_percent','heal_percent','cooldown_change'].includes(e.type)&&e.timing==='continuous')fail(at+': elegí Inicio de turno, Final de turno o Final de ronda para este efecto periódico.');
   if(e.type==='cooldown_on_use'&&e.timing!=='continuous')fail(at+': el cooldown al usar movimientos actúa mientras el entorno esté activo.');
  }
 }
 if(['weathers','scenarios'].includes(category)&&d.imageId&&!slug(d.imageId))fail('Entorno: ID de imagen inválido.');
 if(category==='scenarios'&&d.soundId&&!slug(d.soundId))fail('Escenario: ID de sonido inválido.');
 if(category==='scenarios'&&d.soundVolume!==undefined&&!within(d.soundVolume,0,100))fail('Escenario: volumen debe estar entre 0 y 100 %.');
 if(category==='weathers'&&d.visualOpacity!==undefined&&!within(d.visualOpacity,0,100))fail('Clima: opacidad visual debe estar entre 0 y 100 %.');
 if(category==='fields'&&d.visualColor!==undefined&&!/^#[0-9a-f]{6}$/i.test(d.visualColor))fail('Campo: color visual debe ser hexadecimal #RRGGBB.');
 validateRules(d,category);
}
