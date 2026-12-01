/* Universal Duels · Status tint on the live visible sprite, including every GIF frame.
 * A per-actor SVG compositing filter uses SourceAlpha, so no static PNG mask
 * or extra animated image is required. Definitions are updated independently
 * of the actual sprite element when a status changes mid-battle.
 */
(function (global) {
  'use strict';
  const isColor = value => /^#[a-f0-9]{6}$/i.test(String(value || ''));
  function normalized(side, slot, color, opacity, active) {
    const safeSide = side === 'left' ? 'left' : 'right';
    const safeSlot = Number.isInteger(Number(slot)) && Number(slot) >= 0 && Number(slot) <= 1 ? Number(slot) : 0;
    const safeColor = isColor(color) ? String(color) : '#ff7043';
    const op = Number(opacity);
    const safeOpacity = Number.isFinite(op) ? Math.max(0, Math.min(1, op)) : 0;
    return {
      id: `ud-status-tint-${safeSide}-${safeSlot}`,
      color: safeColor,
      opacity: safeOpacity,
      active: Boolean(active && safeOpacity > 0)
    };
  }
  function definition(side, slot, color, opacity, active) {
    const s = normalized(side, slot, color, opacity, active);
    // Compositing the flood against SourceAlpha creates a tint that precisely
    // follows the moving GIF silhouette rather than a frozen PNG frame.
    const defs = `<svg class="ud-status-filter-def" xmlns="http://www.w3.org/2000/svg" width="0" height="0" aria-hidden="true"><defs><filter id="${s.id}" color-interpolation-filters="sRGB" x="-10%" y="-10%" width="120%" height="120%"><feFlood flood-color="${s.color}" flood-opacity="${s.opacity}" result="udStatusFlood"/><feComposite in="udStatusFlood" in2="SourceAlpha" operator="in" result="udStatusSilhouette"/><feComposite in="udStatusSilhouette" in2="SourceGraphic" operator="over"/></filter></defs></svg>`;
    return { ...s, defs, filter: `url(#${s.id})` };
  }
  global.UDStatusVisual = { normalized, definition };
  if (typeof module !== 'undefined' && module.exports) module.exports = { normalized, definition };
})(typeof window === 'undefined' ? globalThis : window);
