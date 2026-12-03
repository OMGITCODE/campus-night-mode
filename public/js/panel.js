// The left-hand panel: demo clock, controls, campus map and results.

import { esc, region } from './ui.js';
import { fmtTime, fmtSeconds, fmtHHMM, todayAt } from './time.js';
import { afterLastEntry, gateRuleActive, lastEntry } from './nightmode.js';
import { KITCHEN } from './sim.js';
import { mapSvg } from './map.js';
import { rmControls, rmEligibilityCard, rmResultsCard } from './roommate-view.js';
import { btControls, btLogCard, btResultsCard } from './batch-view.js';

const SKELETON = `<div data-r="caption"></div>
  <section class="card panel-card" data-r="clock"></section>
  <section class="card panel-card" data-r="controls"></section>
  <section class="card panel-card" data-r="map"></section>
  <section class="card panel-card" data-r="results"></section>`;

export function renderPanel(el, ctx) {
  if (!el.dataset.ready) {
    el.innerHTML = SKELETON;
    el.dataset.ready = '1';
  }
  const part = (name) => el.querySelector(`[data-r="${name}"]`);
  const { state } = ctx;
  const sample = state.dataMode === 'sample';
  const roommate = sample && state.scenario === 'roommate';
  const batch = sample && state.scenario === 'batch';
  region(part('caption'), caption(ctx));
  region(part('clock'), clockCard(ctx));
  region(
    part('controls'),
    !sample ? liveControls(ctx) : roommate ? rmControls(ctx, scenarioSwitch(state)) : batch ? btControls(ctx, scenarioSwitch(state)) : sampleControls(ctx),
  );
  region(
    part('map'),
    roommate ? rmEligibilityCard(ctx) : batch ? btLogCard(ctx) : `<div class="panel-title">Campus map <span class="muted">schematic</span></div>${mapSvg(ctx)}`,
  );
  region(part('results'), roommate ? rmResultsCard(ctx) : batch ? btResultsCard(ctx) : results(ctx));
}

function caption({ state }) {
  if (!state.caption) return '';
  return `<div class="caption" role="status"><div><b>Paused.</b> ${esc(state.caption)}</div>
    <button class="btn btn-small" data-action="play">Continue ▶</button></div>`;
}

function clockCard({ state, now, campus, clock }) {
  const [hm, ampm] = fmtTime(now).split(' ');
  const on = gateRuleActive(now, campus);
  const late = afterLastEntry(now, campus);
  const last = fmtHHMM(lastEntry(campus));
  const label =
    state.dataMode === 'live' ? 'Real time' : clock.running ? `Demo clock · ${clock.speed}× speed` : 'Demo clock · paused';
  const rule = on
    ? `Gate rule on · riders stop at ${esc(campus.gateName)}`
    : late
      ? `Past the ${last} last entry · riders hand over at ${esc(campus.gateName)}`
      : `Riders can enter · last entry ${last}, gate rule ${fmtHHMM(campus.cutoff)}`;
  return `<div class="panel-title">${label}</div>
    <div class="clock-time">${hm}${clock.isSim ? `<span class="sec">:${fmtSeconds(now)}</span>` : ''}<span class="ampm">${ampm}</span></div>
    <div class="rule-chip ${late ? 'on' : ''}">${rule}</div>`;
}

function nightToggle(state, { coin = false } = {}) {
  const reminder = state.nightMode
    ? `<div class="field"><span>Walking reminder</span><div class="seg" role="group" aria-label="Walking reminder">
    <button data-action="reminder" data-on="1" aria-pressed="${state.reminder}">Timed</button>
    <button data-action="reminder" data-on="0" aria-pressed="${!state.reminder}">Usual</button></div></div>
    ${coin ? `<button class="btn btn-ghost wide" data-action="coin-flip">Flip a coin for the next order</button>` : ''}`
    : '';
  return `<div class="field"><span>Night Mode</span><div class="seg" role="group" aria-label="Night Mode">
    <button data-action="nightmode" data-on="1" aria-pressed="${state.nightMode}">On</button>
    <button data-action="nightmode" data-on="0" aria-pressed="${!state.nightMode}">Off</button></div></div>${reminder}`;
}

/** Switches between the one-order story, the roommate pickup and Menu by Request. */
function scenarioSwitch(state) {
  const s = state.scenario;
  return `<div class="field story-switch"><span>Story</span><div class="seg" role="group" aria-label="Story">
    <button data-action="scenario" data-s="single" aria-pressed="${s === 'single'}">One order</button>
    <button data-action="scenario" data-s="roommate" aria-pressed="${s === 'roommate'}">Roommate</button>
    <button data-action="scenario" data-s="batch" aria-pressed="${s === 'batch'}">Menu by request</button></div></div>`;
}

function sampleControls({ state, clock, campus }) {
  const speeds = [1, 10, 20, 40]
    .map((s) => `<option value="${s}" ${s === clock.speed ? 'selected' : ''}>${s}×</option>`)
    .join('');
  const kitchens = Object.entries(KITCHEN)
    .map(([v, k]) => `<option value="${v}" ${v === state.kitchen ? 'selected' : ''}>${esc(k.label)}</option>`)
    .join('');
  const orderAt = fmtTime(todayAt(campus.cutoff, -20));
  return `${scenarioSwitch(state)}<div class="ctl-row">
      <button class="btn" data-action="${clock.running ? 'pause' : 'play'}">${clock.running ? '❚❚ Pause' : '▶ Play'}</button>
      <label class="speed">Speed <select data-change="speed">${speeds}</select></label>
      <button class="btn btn-ghost" data-action="reset">Reset</button></div>
    <button class="btn btn-primary wide" data-action="story">▶ Play the ${orderAt} story</button>
    <label class="check"><input type="checkbox" data-change="autopause" ${state.autoPause ? 'checked' : ''}> Pause at key moments</label>
    <div class="divider"></div>
    ${nightToggle(state)}
    <label class="field"><span>Kitchen update</span><select data-change="kitchen">${kitchens}</select></label>
    <p class="hint">${
      state.order
        ? 'Changes apply to the next order.'
        : 'One order, two outcomes: play it with the kitchen running late, then finishing early. Night Mode off shows today’s app; “Usual” keeps the landmark and badge but drops the timed reminder.'
    }</p>`;
}

function liveControls({ state }) {
  const s = state.liveStatus;
  if (s.state === 'connected') {
    return `<div class="live-ok">● Connected to Swiggy · read-only</div>
      <p class="small muted">Search real restaurants, then track an order you placed in the Swiggy app. Nothing here can place or change orders.</p>
      ${nightToggle(state, { coin: true })}
      <button class="btn btn-ghost wide" data-action="live-disconnect">Disconnect</button>`;
  }
  if (s.state === 'awaiting_sign_in') {
    const link =
      s.authUrl && /^https:\/\//.test(s.authUrl)
        ? `<a class="btn btn-primary wide" href="${esc(s.authUrl)}" target="_blank" rel="noopener">Open Swiggy sign-in</a>`
        : '';
    return `<div class="panel-title">Finish signing in</div>
      <p class="small">Sign in to Swiggy in the new tab. This page updates when you're done.</p>${link}
      <button class="btn btn-ghost wide" data-action="live-cancel">Cancel</button>`;
  }
  return `<div class="panel-title">Connect your Swiggy account</div>
    <p class="small">Read-only: search restaurants and track orders you place in the Swiggy app. The prototype never orders or pays.</p>
    <button class="btn btn-primary wide" data-action="live-connect" ${state.liveBusy ? 'disabled' : ''}>${state.liveBusy ? 'Connecting…' : 'Connect Swiggy'}</button>
    ${state.liveError ? `<p class="error small">${esc(state.liveError)}</p>` : ''}
    <p class="muted small">Swiggy may not have approved this app yet. If sign-in fails, use Sample data for the demo.</p>`;
}

const KITCHEN_SHORT = { late: 'late', early: 'early', same: 'on time', gap: 'no ETA' };
const modeLabel = (r) => (!r.nightMode ? 'Off' : r.reminder ? 'On' : 'Usual');
const pickupLabel = (r) => (r.where === 'door' ? 'door' : r.expected === 'hostel' ? 'gate*' : 'gate');

function results({ state }) {
  if (state.dataMode === 'live') {
    return `<div class="panel-title">Field test</div>
      <p class="small muted">During a real order, use the Field test log on the student phone, then copy each row into your team's sheet.</p>`;
  }
  if (!state.runs.length) {
    return `<div class="panel-title">Results</div><p class="small muted">Finished runs appear here.</p>`;
  }
  const rows = state.runs
    .map(
      (r) => `<tr><td>${modeLabel(r)}</td><td>${KITCHEN_SHORT[r.kitchen] ?? ''}</td><td>${pickupLabel(r)}</td>
      <td>${r.where === 'door' ? '—' : `${Math.round(r.riderWaitMin)} / ${Math.round(r.studentWaitMin)}`}</td><td>${r.calls}</td></tr>`,
    )
    .join('');
  return `<div class="panel-title">Results <button class="link-btn" data-action="clear-runs">Clear</button></div>
    <table class="runs"><thead><tr><th>Night Mode</th><th>Kitchen</th><th>Pickup</th><th>Waits (min) rider / student</th><th>Calls</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <p class="fineprint">* gate pickup the student didn't expect at payment. Simulated with placeholder timings: replace them with what you measure at the gate.</p>`;
}
