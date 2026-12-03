// A simple schematic of the restaurant, the campus gate and the hostel, with
// the rider and student moving along it.

import { esc } from './ui.js';
import { fmtHHMM } from './time.js';
import { afterLastEntry, lastEntry } from './nightmode.js';

const R = 34; // restaurant
const G = 158; // gate
const H = 276; // hostel
const X = 64; // the route runs down this line

export function mapSvg({ state, d, now, campus, hostel }) {
  const o = state.order;
  const hostelName = o?.hostelName ?? hostel.name;
  const walkMin = o ? o.leftWalkMin ?? o.walkMin : hostel.walkMin;
  const ruleOn = afterLastEntry(now, campus);

  let riderY = null;
  let studentY = H;
  if (o && d) {
    const p = d.riderProgress;
    if (d.riderPhase === 'to_restaurant') riderY = R;
    else if (d.riderPhase === 'to_campus') riderY = p != null ? R + (G - 12 - R) * p : null;
    else if (d.riderPhase === 'to_hostel') riderY = G + (H - G) * Math.min(1, (now - d.riderAtGate) / Math.max(1, d.deliveredAt - d.riderAtGate));
    else if (d.riderPhase === 'at_gate') riderY = G - 12;
    else if (d.riderPhase === 'handed_over') riderY = d.gatePickup ? G - 12 : H - 14;
    else if (p != null) riderY = R + (G - 12 - R) * p; // live estimate
    studentY = H - (H - (G + 12)) * (d.studentProgress ?? 0);
  }

  const rider =
    riderY == null
      ? ''
      : `<g class="dot rider"><circle cx="${X}" cy="${riderY.toFixed(1)}" r="9"/><text x="${X - 16}" y="${(riderY + 4).toFixed(1)}" text-anchor="end">Rider</text></g>`;
  const student = `<g class="dot student"><circle cx="${X}" cy="${studentY.toFixed(1)}" r="9"/><text x="${X - 16}" y="${(studentY + 4).toFixed(1)}" text-anchor="end">You</text></g>`;

  return `<svg class="map" viewBox="0 0 260 300" role="img" aria-label="Schematic map: restaurant, ${esc(campus.gateName)}, ${esc(hostelName)}">
    <rect class="campus" x="6" y="${G - 6}" width="248" height="${H - G + 26}" rx="12"/>
    <text class="campus-label" x="246" y="${G + 12}" text-anchor="end">Campus</text>
    <line class="road" x1="${X}" y1="${R + 12}" x2="${X}" y2="${G - 8}"/>
    <line class="path ${ruleOn ? 'closed' : ''}" x1="${X}" y1="${G + 8}" x2="${X}" y2="${H - 12}"/>
    <g class="node"><rect x="${X - 12}" y="${R - 12}" width="24" height="24" rx="6"/><text x="${X + 22}" y="${R - 1}">Restaurant</text>
      <text class="sub" x="${X + 22}" y="${R + 13}">${esc(o?.restaurantName ?? 'off campus')}</text></g>
    <g class="gate"><rect x="${X - 22}" y="${G - 4}" width="44" height="8" rx="3"/>
      <text x="${X + 30}" y="${G - 1}">${esc(campus.gateName)}</text><text class="sub" x="${X + 30}" y="${G + 13}">${esc(campus.landmark)}</text></g>
    ${ruleOn ? `<text class="rule" x="${X + 22}" y="${(G + H) / 2 + 8}">Gate pickup from ${esc(fmtHHMM(lastEntry(campus)))}</text>` : ''}
    <g class="node hostel"><rect x="${X - 12}" y="${H - 12}" width="24" height="24" rx="6"/><text x="${X + 22}" y="${H - 1}">${esc(hostelName)}</text>
      <text class="sub" x="${X + 22}" y="${H + 13}">${walkMin} min walk to the gate</text></g>
    ${rider}${student}
  </svg>`;
}
