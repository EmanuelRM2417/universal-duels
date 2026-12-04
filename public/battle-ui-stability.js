/* Universal Duels: stable sprites and narration-accurate stat indicators. */
(function (global) {
  'use strict';
  const STAT_BY_LABEL = Object.freeze({
    'Ataque': 'attack', 'Defensa': 'defense',
    'Ataque especial': 'specialAttack', 'Defensa especial': 'specialDefense',
    'Velocidad': 'speed', 'Precisión': 'accuracy', 'Evasión': 'evasion',
    'Prob. de crítico': 'criticalChance', 'Probabilidad de crítico': 'criticalChance'
  });
  const STAT_MESSAGE = /^(Ataque especial|Defensa especial|Probabilidad de crítico|Prob\. de crítico|Ataque|Defensa|Velocidad|Precisión|Evasión) de (.+?) (subió \+|bajó -)(\d+)(?: por .+)?\.$/;
  function parseStatNotice(line, resolveUnit) {
    const match = String(line ?? '').match(STAT_MESSAGE);
    if (!match) return null;
    const unit = resolveUnit(match[2]);
    if (!unit || !Number.isInteger(Number(unit.teamIndex)) || !['left', 'right'].includes(unit.side)) return null;
    return { stat: STAT_BY_LABEL[match[1]], delta: (match[3].startsWith('subió') ? 1 : -1) * Number(match[4]),
      side: unit.side, teamIndex: Number(unit.teamIndex), slot: Number(unit.activeSlot) };
  }
  function sameSpriteSources(before, after) {
    for (const selector of ['.battle-sprite-sheet', '.ud-idle-gif']) {
      if ((before.querySelector(selector)?.getAttribute('src') || '') !== (after.querySelector(selector)?.getAttribute('src') || '')) return false;
    }
    return (before.dataset.view || '') === (after.dataset.view || '');
  }
  function unitKey(unit) {
    return [unit.dataset.side, unit.dataset.slot, unit.dataset.teamIndex, unit.dataset.characterId].join(':');
  }
  function unitSprite(unit) { return unit.querySelector('.battle-sprite-window'); }
  // Update the same live actor node in place: the GIF never gets detached from
  // the document during narration, HP changes or selection-button redraws.
  function updateActor(current, incoming) {
    current.className = incoming.className;
    current.style.cssText = incoming.style.cssText;
    for (const selector of ['.battle-nameplate', '.battle-stat-layer']) {
      const existing = current.querySelector(selector), replacement = incoming.querySelector(selector);
      if (existing && replacement) {
        if(selector==='.battle-stat-layer' && existing.innerHTML===replacement.innerHTML)continue;
        existing.replaceWith(replacement);
      }
    }
    const sprite = unitSprite(current), fresh = unitSprite(incoming);
    if (sprite && fresh) {
      // Keep the GIF connected while updating its tint and changing statuses.
      sprite.classList.toggle('ud-has-status', fresh.classList.contains('ud-has-status'));
      for (const name of ['--status-color', '--status-opacity', '--ud-status-filter']) {
        const value = fresh.style.getPropertyValue(name);
        if (value) sprite.style.setProperty(name, value);
        else sprite.style.removeProperty(name);
      }
      const oldFilter = sprite.querySelector('.ud-status-filter-def');
      const nextFilter = fresh.querySelector('.ud-status-filter-def');
      if (oldFilter && nextFilter && oldFilter.outerHTML !== nextFilter.outerHTML) oldFilter.replaceWith(nextFilter);
      else if (!oldFilter && nextFilter) sprite.prepend(nextFilter);
      else if (oldFilter && !nextFilter) oldFilter.remove();
    }
  }
  function replaceStage(stage, markup) {
    const template = document.createElement('template');
    template.innerHTML = markup;
    const oldUnits = new Map();
    for (const unit of stage.querySelectorAll('.battle-unit[data-side][data-slot][data-team-index][data-character-id]')) {
      oldUnits.set(unitKey(unit), unit);
    }
    const retained = new Set();
    let cursor = stage.firstElementChild;
    // Reorder only where required, retaining existing <img> elements in the
    // connected stage. This also avoids replaying GIFs after every log line.
    for (const incoming of [...template.content.children]) {
      let target = incoming;
      if (incoming.classList.contains('battle-unit')) {
        const previous = oldUnits.get(unitKey(incoming));
        if (previous && unitSprite(previous) && unitSprite(incoming) && sameSpriteSources(unitSprite(previous), unitSprite(incoming))) {
          updateActor(previous, incoming);
          target = previous;
        }
      } else {
        // Scenery layers are also retained unless their image / CSS changes.
        const existing = [...stage.children].find(el => !retained.has(el) && el.outerHTML === incoming.outerHTML);
        const bossBar=incoming.classList.contains('ud-boss-header')?stage.querySelector('.ud-boss-header'):null;
        if(bossBar){bossBar.dataset.phase=incoming.dataset.phase;bossBar.querySelector('.ud-boss-track i').style.width=incoming.querySelector('.ud-boss-track i').style.width;bossBar.querySelector('.ud-boss-track').setAttribute('aria-valuenow',incoming.querySelector('.ud-boss-track').getAttribute('aria-valuenow'));bossBar.querySelector('span').textContent=incoming.querySelector('span').textContent;target=bossBar;}
        else if (existing) target = existing;
      }
      retained.add(target);
      if (target === cursor) cursor = cursor.nextElementSibling;
      else stage.insertBefore(target, cursor);
    }
    for (const child of [...stage.children]) if (!retained.has(child)) child.remove();
  }
  global.UDBattleStability = { parseStatNotice, sameSpriteSources, replaceStage };
  if (typeof module !== 'undefined' && module.exports) module.exports = global.UDBattleStability;
})(typeof window === 'undefined' ? globalThis : window);
