// A mock of what the rider would see. Swiggy's rider app isn't part of the
// MCP tools, so this screen is always simulated.

import { esc, region, badgeChip } from './ui.js';
import { fmtTime, fmtTimer, fmtHHMM, fmtMinutes } from './time.js';
import { afterLastEntry, badgeLabel, meetingPoint } from './nightmode.js';
import { SAMPLE_GATE_BADGES } from './sim.js';

export function renderRider(el, ctx) {
  region(el, riderHtml(ctx));
}

function riderHtml(ctx) {
  const { state } = ctx;
  const o = state.order;
  const badge = `<div class="rider-badge">Rider app · mock</div>`;
  if (!o) {
    return `${badge}<div class="rider-idle"><div class="rider-idle-icon" aria-hidden="true">🛵</div><p>Waiting for an order</p>
      <p class="muted small">Place an order on the student phone to start.</p></div>`;
  }
  return badge + (o.kind === 'live' ? liveRider(ctx) : sampleRider(ctx));
}

/** Offer tags: "Main Gate pickup confirmed", and "Student notified" only once the prompt went out. */
function tags(o, d, campus) {
  const out = [];
  if (d.locked) out.push(`<span class="r-tag">${esc(campus.gateName)} pickup confirmed</span>`);
  if (o.notifiedAt) out.push(`<span class="r-tag ok">Student notified ${fmtTime(o.notifiedAt)}</span>`);
  return out.length ? `<div class="r-tags">${out.join('')}</div>` : '';
}

function customerLine(o, d, now) {
  switch (d.studentPhase) {
    case 'walking': {
      const gap = d.riderPhase === 'at_gate' && d.studentAtGate > now ? `<div class="r-gap">${fmtMinutes(d.studentAtGate - now)} until they arrive</div>` : '';
      return `Student on the way · reaches the gate ~${fmtTime(d.studentAtGate)}${gap}`;
    }
    case 'at_gate':
      return 'Student is at the gate · match the badge';
    case 'collected':
      return 'Handed over';
    default:
      if (!d.reminderOn) return 'Student not on the way yet';
      if (d.alertActive) return `Student told to leave at ${fmtTime(d.promptAt ?? now)} · not on the way yet`;
      if (!d.plan || d.plan.state === 'no_eta') return 'Waiting for a fresh ETA before reminding the student';
      return `Student will be reminded at ${fmtTime(d.plan.leaveAt)}`;
  }
}

/** The handover point, badge and customer status for a Night Mode gate pickup. */
function nightBoxes(o, d, now, campus, others = []) {
  const done = d.studentPhase === 'collected';
  const lock = d.locked ? `<div class="small">Locked by the student at checkout. Wait here even if you're early.</div>` : '';
  const pct = Math.round((d.studentProgress ?? 0) * 100);
  const booth = others.length && !done
    ? `<div class="r-box"><div class="r-box-title">Other pickups at this booth</div><div class="small">${others.map((b) => esc(badgeLabel(b))).join(' · ')}</div></div>`
    : '';
  return `<div class="r-box night"><div class="r-box-title">Hand over at</div><b>${esc(meetingPoint(campus))}</b>${lock}</div>
    ${o.badge ? `<div class="r-box"><div class="r-box-title">${done ? 'Badge' : 'Show this badge at the booth'}</div>${badgeChip(o.badge, { retired: done })}</div>` : ''}
    <div class="r-box"><div class="r-box-title">Customer</div><div>${customerLine(o, d, now)}</div>
    ${d.studentPhase === 'walking' ? `<div class="bar small"><span style="width:${pct}%"></span></div>` : ''}</div>${booth}`;
}

function sampleRider({ state, d, now, campus }) {
  const o = state.order;
  const gate = campus.gateName;
  const gateNight = d.gatePickup || afterLastEntry(d.riderAtGate, campus);

  let status;
  switch (d.riderPhase) {
    case 'to_restaurant':
      status = ['Pick up at restaurant', `${o.restaurantName} · ready in a few minutes`];
      break;
    case 'to_campus':
      status = ['Heading to campus', `Reach ${gate} around ${fmtTime(d.riderAtGate)}`];
      break;
    case 'to_hostel':
      status = ['Entering campus', `Deliver to ${o.hostelName}`];
      break;
    case 'at_gate':
      status = [`At ${gate}`, `Waiting ${fmtTimer(now - d.riderAtGate)}`];
      break;
    default:
      status = [
        'Handed over',
        d.gatePickup
          ? `${fmtTime(d.handoffAt)} · waited ${fmtMinutes(d.handoffAt - d.riderAtGate)} at the gate`
          : fmtTime(d.handoffAt),
      ];
  }

  let customer = '';
  if (o.nightMode && (d.gateExpected || gateNight)) {
    customer = nightBoxes(o, d, now, campus, SAMPLE_GATE_BADGES);
  } else if (gateNight && d.riderPhase === 'at_gate') {
    customer = `<div class="r-box warn"><div class="r-box-title">Can't go in this late</div>
      <div>Customer isn't at the gate. No update from them.</div></div>`;
  } else if (gateNight && d.riderPhase === 'handed_over') {
    customer = `<div class="r-box"><div class="r-box-title">Handed over at</div><div>${esc(gate)}</div></div>`;
  } else {
    customer = `<div class="r-box"><div class="r-box-title">Deliver to</div><div>${esc(o.hostelName)}, campus</div></div>`;
  }

  const calls = d.calls?.length
    ? `<div class="r-box"><div class="r-box-title">Calls to customer</div><div>${d.calls.map((t) => fmtTime(t)).join(', ')}</div></div>`
    : '';
  const ringing = d.ringing ? `<div class="r-calling">Calling customer…</div>` : '';

  return `<div class="r-order"><div class="r-order-id">Order ${esc(o.id)}</div><div class="muted small">${esc(o.restaurantName)} → ${esc(o.hostelName)}</div></div>
    ${o.nightMode ? tags(o, d, campus) : ''}
    <div class="r-status"><div class="r-status-title">${esc(status[0])}</div><div class="muted">${esc(status[1])}</div></div>
    ${ringing}${customer}${calls}`;
}

function liveRider({ state, d, now, campus }) {
  const o = state.order;
  const night = o.nightMode && d.gateExpected;
  return `<p class="muted small pad">The rider app isn't connected. In a real rollout, the rider would see:</p>
    <div class="r-order"><div class="r-order-id">Order ${esc(o.id)}</div><div class="muted small">${esc(o.hostelName)}</div></div>
    ${o.nightMode ? tags(o, d, campus) : ''}
    ${d.gateEta != null ? `<div class="r-status"><div class="r-status-title">Reach ${esc(campus.gateName)}</div><div class="muted">around ${fmtTime(d.gateEta)} (Swiggy ETA)</div></div>` : ''}
    ${night ? nightBoxes(o, d, now, campus) : `<div class="r-box"><div class="r-box-title">Deliver to</div><div>${esc(o.hostelName)}, campus</div></div>`}
    ${night ? '' : `<p class="muted small pad">After ${fmtHHMM(campus.cutoff)}, Night Mode would show the gate handover here.</p>`}`;
}
