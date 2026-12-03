// Tiny helpers for building the screens.

import { badgeHex, badgeLabel } from './nightmode.js';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapes text for safe use inside HTML. */
export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ESCAPES[c]);
}

/** Replaces an element's content only when it changed, so focus and scroll survive re-renders. */
export function region(el, html) {
  if (el && el.__html !== html) {
    el.innerHTML = html;
    el.__html = html;
  }
}

export function rupees(amount) {
  return amount == null ? '' : `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export function initials(name) {
  return String(name ?? '')
    .split(/\s+/)
    .filter((w) => /[a-z0-9]/i.test(w))
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join('');
}

export function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

const BADGE_SHAPE_SVG = {
  triangle: '<polygon points="20,3 38,36 2,36"/>',
  circle: '<circle cx="20" cy="20" r="18"/>',
  square: '<rect x="3" y="3" width="34" height="34" rx="4"/>',
  diamond: '<polygon points="20,1 39,20 20,39 1,20"/>',
};

/**
 * The gate badge: a coloured shape with its number, plus the written label,
 * on a white chip so it stays high-contrast on light and dark screens.
 * `badge` is { color, shape, number }.
 */
export function badgeChip(badge, { retired = false } = {}) {
  if (!badge) return '';
  const label = badgeLabel(badge);
  const y = badge.shape === 'triangle' ? 30 : 25;
  return `<div class="gate-badge ${retired ? 'retired' : ''}" role="img" aria-label="Badge: ${esc(label)}${retired ? ' (retired)' : ''}">
    <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><g fill="${esc(badgeHex(badge))}">${BADGE_SHAPE_SVG[badge.shape] ?? BADGE_SHAPE_SVG.circle}</g>
    <text x="20" y="${y}" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">${esc(badge.number)}</text></svg>
    <span>${esc(label)}</span>${retired ? '<small>retired</small>' : ''}</div>`;
}
