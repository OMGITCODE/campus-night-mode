// Screens for Campus Menu by Request: the student phone (Meera, with a tab for
// Aisha), the kitchen phone, the gate phone (the rider, then the attendant) and
// the panel cards. Everything is drawn from what deriveBatch() works out, so
// the three phones always agree.

import { esc, region, badgeChip, rupees, plural } from './ui.js';
import { MIN, fmtTime, fmtTimer } from './time.js';
import { badgeLabel, meetingPoint } from './nightmode.js';
import { AISHA, ATTENDANT, DISHES, MEERA, RUNS, checkQuote, storyIssue, studentState } from './batch.js';

/** Replaces the screen's skeleton when another scenario used it last. */
function screen(el, key, html) {
  if (el.dataset.screen !== key) {
    el.innerHTML = html;
    el.dataset.screen = key;
    el.__html = undefined; // the one-order rider screen renders into this element directly
  }
  return (name) => el.querySelector(`[data-r="${name}"]`);
}

const nameOf = (sc, id) => esc(sc.people[id]?.name ?? id);
const portions = (n) => plural(n, 'portion');
const slotText = (o, slot) => fmtTime(o.slotTimes[slot]);

function toast(state) {
  return state.toast ? `<div class="toast" role="status">${esc(state.toast.text)}</div>` : '';
}

// ---- Student phone -------------------------------------------------------------------------

const STUDENT = `<div class="app-head" data-r="head"></div>
  <div class="app-scroll"><div data-r="status"></div><div data-r="bag"></div><div data-r="main"></div></div>`;

function studentHead({ state, sc, campus }) {
  const p = sc.people[state.bt.tab];
  const tabs = [MEERA, AISHA]
    .map((id) => `<button data-action="bt-tab" data-id="${id}" aria-pressed="${id === state.bt.tab}">${nameOf(sc, id)}</button>`)
    .join('');
  return `<div class="head-row"><div class="head-title">Sunday menu by request
      <div class="head-sub">${esc(p.name)} · ${esc(p.hostelName)} · ${p.walkMin}-min walk to ${esc(campus.gateName)}</div></div></div>
    <div class="seg seg-small bt-tabs" role="group" aria-label="Whose phone">${tabs}</div>`;
}

function requestBoard({ v }, s) {
  const rows = v.board
    .map((d) => {
      const mine = d.students.includes(s.id);
      return `<div class="bt-dish"><div><b>${esc(d.name)}</b><div class="muted small">${plural(d.students.length, 'student')} asked</div></div>
        ${mine ? '<span class="tag tag-door">Requested ✓</span>' : `<button class="btn btn-small" data-action="bt-request" data-dish="${esc(d.id)}">Request</button>`}</div>`;
    })
    .join('');
  return `<div class="card"><div class="card-kicker">Request board · Sunday</div>
    <div class="card-title">What should a kitchen cook tonight?</div>${rows}
    <p class="muted small">Free: no payment and no hold. If a kitchen posts your dish, you'll be notified.</p></div>`;
}

/** Portions counted when reservations closed: the ticket, or what was released and refunded. */
function closingCount(v) {
  if (v.ticket) return v.ticket.qty;
  return v.res.filter((r) => r.status === 'released' || r.status === 'refunded').reduce((n, r) => n + r.qty, 0);
}

function progress(v) {
  const o = v.offer;
  const closed = v.phase === 'closed';
  const n = closed ? closingCount(v) : v.counts.active;
  const pct = Math.min(100, Math.round((n / o.min) * 100));
  const line = closed
    ? `Closed at <b>${n} of ${o.min}</b> portions${v.outcome === 'ran' ? ` · ${plural(v.bags.length, 'student')}` : ''}`
    : `${n >= o.min ? `<b>${n}</b> portions reserved · minimum ${o.min} reached` : `<b>${n} of ${o.min}</b> portions reserved`} · ${plural(v.counts.buyers, 'student')} · ${v.counts.left} left of ${o.max}`;
  return `<div class="bt-progress"><div class="bar small"><span style="width:${pct}%"></span></div><div class="small">${line}</div></div>`;
}

function reserveControls(ctx, s) {
  const { v, state } = ctx;
  const o = v.offer;
  if (state.bt.sheet?.student === s.id) return '<p class="small muted">Check the pickup time above, then approve.</p>';
  const allowed = o.perBuyer - s.qty;
  if (allowed <= 0) return `<p class="small"><b>You have ${portions(s.qty)}</b>, the most one student can reserve.</p>`;
  if (v.counts.left <= 0) return '<p class="small"><b>Sold out.</b> Every portion is reserved.</p>';
  const qty = Math.min(Math.max(1, state.bt.qty), allowed);
  return `<div class="bt-reserve"><div class="stepper" role="group" aria-label="Portions">
      <button data-action="bt-qty" data-d="-1" aria-label="One fewer" ${qty <= 1 ? 'disabled' : ''}>−</button><span>${qty}</span>
      <button data-action="bt-qty" data-d="1" aria-label="One more" ${qty >= allowed ? 'disabled' : ''}>+</button></div>
    <button class="btn btn-primary" data-action="bt-sheet" data-qty="${qty}">${s.qty ? 'Add' : 'Reserve'} ${qty} · ${rupees(qty * o.price)}</button></div>`;
}

/** What the student sees before approving: the slot, the walk and the leave time. */
function sheet({ v, campus }, s, sh) {
  const o = v.offer;
  return `<div class="card bt-sheet" role="group" aria-label="Before you approve"><div class="card-kicker">Before you approve · ${esc(o.dishName)}</div>
    <div class="bt-total">${sh.qty} × ${rupees(o.price)} = <b>${rupees(sh.total)}</b></div>
    <dl class="facts"><dt>Pickup</dt><dd><b>${fmtTime(sh.slotAt)}</b> at ${esc(meetingPoint(campus))}${sh.keepsSlot ? ' · same bag' : ''}</dd>
      <dt>Walk</dt><dd>${sh.walkMin} min from ${esc(s.hostelName)}</dd><dt>Leave by</dt><dd><b>${fmtTime(sh.leaveAt)}</b></dd></dl>
    <p class="small">${
      sh.chargedNow
        ? `Payments are being taken now, so ${rupees(sh.total)} is charged when you approve. If the batch doesn't run, you'll get a simulated refund.`
        : "You can cancel until payments are taken. If the batch doesn't run after payment, you'll get a simulated refund."
    }</p>
    <button class="btn btn-night wide" data-action="bt-approve">${sh.chargedNow ? 'Approve simulated payment' : 'Approve simulated hold'}</button>
    <button class="link-btn" data-action="bt-sheet-close">Not now</button></div>`;
}

function offerCard(ctx, s) {
  const { v } = ctx;
  const o = v.offer;
  const open = v.phase === 'open';
  const asked = s.requested.includes(o.dish);
  const notice = asked && open && !s.res.length ? `<div class="bt-notify" role="status">🔔 Your request is on: a kitchen posted ${esc(o.dishName)}.</div>` : '';
  const when = open
    ? `Reserve by <b>${fmtTime(o.deadlineAt)}</b>. Cooked only if ${o.min} portions are paid by then.`
    : `Reservations closed at ${fmtTime(o.deadlineAt)}.`;
  return `${notice}<div class="card bt-offer"><div class="card-kicker">Tonight · pickup at ${esc(o.gate)} from ${fmtTime(o.slotTimes[0])}</div>
    <div class="card-title">${esc(o.dishName)} · ${rupees(o.price)} all-in</div>
    <div class="small">${esc(o.portion)} · up to ${o.perBuyer} per student</div>
    ${o.reason ? `<div class="bt-reason"><span>Why ${o.min}?</span> ${esc(o.reason)}</div>` : ''}
    ${progress(v)}<p class="small muted">${when}</p>${open ? reserveControls(ctx, s) : ''}</div>`;
}

const REFUSED = {
  closed: (o) => `Reservations closed at ${fmtTime(o.deadlineAt)}.`,
  limit: (o, a) => `The limit is ${o.perBuyer} per student. You can add ${a.allowed} more.`,
  sold_out: () => 'Sold out: nothing was reserved.',
  only_left: (o, a) => `Only ${portions(a.left)} left, so your request for ${a.qty} wasn't reserved.`,
  slot_full: (o, a) => `The ${slotText(o, a.slot)} slot filled before you approved${a.next != null ? `. Next free slot: ${slotText(o, a.next)}` : ''}. Nothing was reserved.`,
  no_slot: () => 'Every pickup slot is full.',
  capture_started: () => "Payments have been taken, so this reservation can't be cancelled.",
  not_open: () => 'No offer is open.',
};

function statusCard(ctx, s) {
  const { v } = ctx;
  const o = v.offer;
  if (!o) return '';
  const a = s.lastAttempt;
  const refusal =
    a && !a.ok && a.t >= v.now - 15 * MIN && REFUSED[a.reason]
      ? `<div class="bt-refused" role="status">${esc(REFUSED[a.reason](o, a))}${
          a.reason === 'slot_full' && a.next != null && v.phase === 'open'
            ? ` <button class="link-btn" data-action="bt-sheet" data-qty="${a.qty}">See the ${slotText(o, a.next)} slot</button>`
            : ''
        }</div>`
      : '';
  if (!s.res.length) return refusal;
  const by = (st) => s.res.filter((r) => r.status === st);
  const amount = (list) => list.reduce((n, r) => n + r.qty * o.price, 0);
  const qtyOf = (list) => list.reduce((n, r) => n + r.qty, 0);
  const heldList = by('held');
  const paidList = by('paid');
  const lines = [];
  let title = '';
  let tone = '';
  const short = Math.max(0, o.min - v.counts.paid);
  if (paidList.length && v.outcome === 'ran') {
    title = `Confirmed · ${portions(qtyOf(paidList))} · ${rupees(amount(paidList))} paid`;
    tone = 'ok';
  } else if (paidList.length && v.ticket) {
    title = `Confirmed · ${rupees(amount(paidList))} paid`;
    lines.push(`The kitchen has one prep ticket for ${v.ticket.qty} portions. Your bag is in the ${slotText(o, s.slot)} slot.`);
    tone = 'ok';
  } else if (paidList.length) {
    title = `${rupees(amount(paidList))} paid · ${short} more ${short === 1 ? 'portion' : 'portions'} needed by ${fmtTime(o.deadlineAt)}`;
    lines.push(`If the batch expires, we'll refund ${rupees(amount(paidList))}.`);
  }
  if (heldList.length) {
    const cancel = !v.captureStarted
      ? heldList.map((r) => `<button class="btn btn-small btn-ghost" data-action="bt-cancel" data-id="${esc(r.id)}">Cancel ${r.qty}</button>`).join(' ')
      : '';
    if (!title) title = `Hold ${rupees(amount(heldList))} · ${portions(qtyOf(heldList))} · ${slotText(o, s.slot)} slot`;
    else lines.push(`Also held: ${portions(qtyOf(heldList))}.`);
    lines.push(`Not charged yet. ${v.counts.active} of ${o.min} reserved; payment is taken from everyone once ${o.min} are reserved.${cancel ? `<div class="bt-actions">${cancel}</div>` : ''}`);
  }
  for (const r of by('failed')) lines.push(`<b>Payment failed</b> for ${portions(r.qty)} at ${fmtTime(r.failedAt)}: ${r.qty === 1 ? 'it was' : 'they were'} released and you weren't charged.`);
  for (const r of by('cancelled')) lines.push(`You cancelled ${portions(r.qty)} at ${fmtTime(r.cancelledAt)}. The hold was released.`);
  const released = by('released');
  const refunded = by('refunded');
  if (released.length || refunded.length) {
    title = `Didn't reach ${o.min} by ${fmtTime(o.deadlineAt)}`;
    tone = 'off';
    if (released.length) lines.push(`Your hold for ${portions(qtyOf(released))} was released. You weren't charged.`);
    if (refunded.length) lines.push(`${rupees(amount(refunded))} refunded (simulated).`);
  }
  if (!title) title = by('failed').length ? 'Payment failed' : 'No active reservation';
  return `${refusal}<div class="card bt-status ${tone}"><div class="card-kicker">Your reservation</div><div class="status-title">${title}</div>
    ${lines.map((l) => `<p class="small">${l}</p>`).join('')}</div>`;
}

function bagCards(ctx, s) {
  const { v, campus } = ctx;
  const o = v.offer;
  const b = s.bag;
  if (!b) return '';
  const gate = esc(campus.gateName);
  const where = b.collectedAt
    ? `✓ Collected at ${fmtTime(b.collectedAt)}`
    : b.notCollected
      ? `Not collected · ${ATTENDANT} kept the bag at ${fmtTime(v.endedAt)}. No automatic refund.`
      : b.holder === 'attendant'
        ? `With ${ATTENDANT} at ${gate} since ${fmtTime(v.transferAt)}`
        : b.holder === 'rider'
          ? `With the rider at ${gate} since ${fmtTime(v.arrivedAt)}`
          : `At the kitchen · reaches ${gate} by ${fmtTime(o.dropAt)}`;
  const bag = `<div class="card meet-card"><div class="card-kicker">Bag #${b.label} · ${b.qty} × ${esc(o.dishName)} · ${fmtTime(b.slotAt)} slot</div>
    <div class="meet"><span class="meet-label">Pick up at</span><b>${esc(meetingPoint(campus))}</b></div>
    ${badgeChip(b.badge, { retired: Boolean(b.collectedAt) })}
    <div class="muted small">Your bag PIN <b class="pin-inline">${esc(b.pin)}</b>. Show it to ${ATTENDANT}: only this PIN hands the bag over.</div>
    <div class="locked-note">${where}</div></div>`;
  let reminder = '';
  const plan = s.plan;
  if (plan && s.alertActive) {
    reminder = `<div class="card leave-card alert" role="alert"><div class="alert-title">Leave now</div>
      <p>It's a ${s.walkMin}-minute walk from ${esc(s.hostelName)}, so you'll reach ${gate} about <b>${fmtTime(plan.earliestAtGate)}</b>. Your slot starts at <b>${fmtTime(b.slotAt)}</b>.</p></div>`;
  } else if (plan) {
    reminder = `<div class="card leave-card"><div class="card-title">Plan to leave at</div><div class="leave-time">${fmtTime(plan.leaveAt)}</div>
      <p class="muted small">Your slot starts at ${fmtTime(b.slotAt)} and the walk from ${esc(s.hostelName)} takes ${s.walkMin} min. We'll remind you when it's time.</p></div>`;
  }
  return reminder + bag;
}

export function renderBatchStudent(el, ctx) {
  const { v, state } = ctx;
  const part = screen(el, 'bt-student', STUDENT);
  const s = studentState(v, state.bt.tab);
  region(part('head'), studentHead(ctx));
  // The approval sheet goes first, so the pickup time is on screen before paying.
  const sh = state.bt.sheet?.student === s.id && v.phase === 'open' ? sheet(ctx, s, state.bt.sheet) : '';
  region(part('status'), sh + statusCard(ctx, s));
  region(part('bag'), v.outcome === 'ran' ? bagCards(ctx, s) : '');
  region(part('main'), v.offer ? offerCard(ctx, s) : requestBoard(ctx, s));
  region(el.parentElement.querySelector('.toast-layer'), toast(state));
}

// ---- Kitchen phone ---------------------------------------------------------------------------

const KITCHEN = `<div class="app-head" data-r="head"></div>
  <div class="app-scroll"><div data-r="demand"></div><div data-r="form"></div><div data-r="live"></div><div data-r="ticket"></div><div data-r="pack"></div></div>`;

function demandCard({ v }) {
  const top = Math.max(1, ...v.board.map((d) => d.students.length));
  const rows = [...v.board]
    .sort((a, b) => b.students.length - a.students.length)
    .map((d) => {
      const n = d.students.length;
      const posted = v.offer?.dish === d.id;
      return `<div class="bt-count ${posted ? 'on' : ''}"><span>${esc(d.name)}${posted ? ' · posted' : ''}</span><b>${n}</b>
        <div class="bar small"><span style="width:${Math.round((n / top) * 100)}%"></span></div></div>`;
    })
    .join('');
  const head = v.offer ? `Requests · closed at ${fmtTime(v.postedAt)}` : 'Requests so far';
  return `<div class="card"><div class="card-kicker">${head}</div>${rows}
    <p class="muted small">Students who asked, free. A request holds nothing. Sample counts.</p></div>`;
}

const FIELDS = [
  ['portion', 'One portion', 'text', 'maxlength="60"'],
  ['price', 'Price, all-in (₹)', 'number', 'min="1" max="5000" step="1"'],
  ['min', 'Minimum portions', 'number', 'min="1" max="64" step="1"'],
  ['max', 'Maximum portions', 'number', 'min="1" max="64" step="1"'],
  ['perBuyer', 'Most per student', 'number', 'min="1" max="10" step="1"'],
  ['deadline', 'Reservations close', 'time', ''],
  ['firstSlot', 'First pickup slot', 'time', ''],
  ['slots', 'Slots (15 min, 8 bags each)', 'number', 'min="1" max="8" step="1"'],
];

/** The quote form. Its HTML depends only on the draft quote, so typing in it is never interrupted. */
function quoteForm({ v, state, now }) {
  const q = state.bt.quote;
  const errors = checkQuote(q);
  const err = (k) => (errors[k] ? `<span class="bt-err">${esc(errors[k])}</span>` : '');
  const dishes = Object.entries(DISHES)
    .map(([id, d]) => `<option value="${id}" ${id === q.dish ? 'selected' : ''}>${esc(d.name)} (${v.board.find((b) => b.id === id).students.length} asked)</option>`)
    .join('');
  const fields = FIELDS.map(
    ([k, label, type, attrs]) =>
      `<label class="bt-field"><span>${label}</span><input type="${type}" ${attrs} data-change="bt-quote" data-field="${k}" value="${esc(q[k])}">${err(k)}</label>`,
  ).join('');
  const valid = !Object.keys(errors).length;
  const late = valid && v.sc.at(q.deadline) <= now;
  const asked = v.board.find((d) => d.id === q.dish)?.students.length ?? 0;
  return `<div class="card bt-form"><div class="card-kicker">Your offer</div>
    <label class="bt-field"><span>Dish</span><select data-change="bt-quote" data-field="dish">${dishes}</select>${err('dish')}</label>
    <div class="bt-grid">${fields}</div>
    <label class="bt-field"><span>Why this minimum (shown to students)</span><textarea rows="3" maxlength="240" data-change="bt-quote" data-field="reason">${esc(q.reason)}</textarea>${err('reason')}</label>
    ${late ? `<p class="bt-err">Reservations would close at ${fmtTime(v.sc.at(q.deadline))}, which has passed. Change the times to post today.</p>` : ''}
    <button class="btn btn-primary wide" data-action="bt-post" ${valid && !late ? '' : 'disabled'}>Post offer · notify ${plural(asked, 'student')}</button>
    <p class="muted small">Students pay nothing until ${valid ? q.min : 'the minimum'} portions are reserved. Terms are frozen once posted.</p></div>`;
}

function postedTerms({ v }) {
  const o = v.offer;
  return `<div class="card"><div class="card-kicker">Posted ${fmtTime(v.postedAt)} · terms frozen</div>
    <div class="card-title">${esc(o.dishName)} · ${rupees(o.price)} all-in</div>
    <dl class="facts"><dt>Portion</dt><dd>${esc(o.portion)}</dd><dt>Batch</dt><dd>minimum ${o.min}, maximum ${o.max}, up to ${o.perBuyer} each</dd>
      <dt>Close</dt><dd>${fmtTime(o.deadlineAt)}</dd><dt>Slots</dt><dd>${o.slotTimes.map((t) => fmtTime(t)).join(', ')}</dd></dl></div>`;
}

function liveCounts({ v }) {
  const o = v.offer;
  if (!o || v.phase !== 'open') return '';
  const c = v.counts;
  const state = v.captureStarted
    ? `Minimum reached at ${fmtTime(v.captureAt)}: payments taken, new reservations charged at once.`
    : `Waiting for ${o.min} reserved portions before taking any payment.`;
  return `<div class="card"><div class="card-kicker">Reservations · until ${fmtTime(o.deadlineAt)}</div>
    <div class="bt-stats"><div><b>${c.requested}</b><span>asked</span></div><div><b>${c.buyers}</b><span>reserving</span></div>
      <div><b>${c.held}</b><span>held</span></div><div><b>${c.paid}</b><span>paid</span></div></div>
    ${progress(v)}<p class="small">${state}</p>${v.failArmed ? '<p class="small bt-test">Test control: the next capture will fail.</p>' : ''}</div>`;
}

function ticketCard({ v }) {
  const o = v.offer;
  if (!o) return '';
  if (v.outcome === 'expired') {
    const released = v.res.filter((r) => r.status === 'released').reduce((n, r) => n + r.qty, 0);
    return `<div class="card bt-ticket off"><div class="card-kicker">${fmtTime(v.closedAt)} · batch expired</div>
      <div class="card-title">No prep ticket</div>
      <p class="small">Below the minimum of ${o.min} at ${fmtTime(v.closedAt)}. ${released ? `${portions(released)} on hold released.` : ''} ${v.refunds.length ? `${plural(v.refunds.length, 'refund')}, ${rupees(v.money.refunded)} (simulated).` : 'Nobody was charged.'}</p></div>`;
  }
  if (!v.ticket) return '';
  const t = v.ticket;
  const note = t.frozenAt
    ? `Frozen at ${fmtTime(t.frozenAt)} · ${plural(v.bags.length, 'bag')} labelled by slot`
    : `Issued ${fmtTime(t.issuedAt)}${t.updatedAt ? ` · updated ${fmtTime(t.updatedAt)}` : ''}. Later payments update this ticket.`;
  return `<div class="card bt-ticket"><div class="card-kicker">Prep ticket · one per batch</div>
    <div class="card-title">${t.qty} × ${esc(o.dishName)}</div><p class="small">${note}</p></div>`;
}

function bagState(v, b) {
  if (b.collectedAt) return `<span class="ok">✓ ${fmtTime(b.collectedAt)}</span>`;
  if (b.notCollected) return '<span class="bad">not collected</span>';
  return { kitchen: 'packed', rider: 'with rider', attendant: `with ${ATTENDANT}` }[b.holder] ?? '';
}

function packingList({ v, sc }) {
  const o = v.offer;
  if (v.outcome !== 'ran') return '';
  const groups = o.slotTimes
    .map((t, i) => {
      const bags = v.bags.filter((b) => b.slot === i);
      if (!bags.length) return '';
      const rows = bags
        .map((b) => `<tr><td>#${b.label}</td><td>${nameOf(sc, b.student)}</td><td>${b.qty}</td><td>${esc(badgeLabel(b.badge))}</td><td>${bagState(v, b)}</td></tr>`)
        .join('');
      return `<tr class="bt-slot"><th colspan="5">${fmtTime(t)} · ${plural(bags.length, 'bag')} · ${portions(bags.reduce((n, b) => n + b.qty, 0))}</th></tr>${rows}`;
    })
    .join('');
  return `<div class="card"><div class="card-kicker">Packing list</div><table class="runs bt-pack"><tbody>${groups}</tbody></table></div>`;
}

export function renderKitchen(el, ctx) {
  const { v } = ctx;
  const part = screen(el, 'bt-kitchen', KITCHEN);
  region(part('head'), `<div class="head-row"><div class="head-title">Partner kitchen · mock<div class="head-sub">Menu by request · Sunday · sample kitchen</div></div></div>`);
  region(part('demand'), demandCard(ctx));
  region(part('form'), v.offer ? postedTerms(ctx) : quoteForm(ctx));
  region(part('live'), liveCounts(ctx));
  region(part('ticket'), ticketCard(ctx));
  region(part('pack'), packingList(ctx));
}

// ---- Gate phone: the rider, then the attendant ----------------------------------------------

const GATE = `<div data-r="who"></div><div data-r="order"></div><div data-r="status"></div><div data-r="pad"></div><div data-r="list"></div>`;

/** The bag the keypad is for: the one picked, else Meera's, else the next bag still waiting. */
export function padBag(state, v) {
  const waiting = (b) => b && b.collectedAt == null && !b.notCollected;
  const picked = v.bags.find((b) => b.id === state.bt.pinFor);
  if (waiting(picked)) return picked;
  const meera = v.bags.find((b) => b.student === MEERA);
  if (waiting(meera)) return meera;
  return v.bags.find((b) => waiting(b) && b.slotAt <= v.now) ?? v.bags.find(waiting) ?? null;
}

const SCAN_TEXT = {
  wrong_pin: () => `Wrong PIN. Keep the bag.`,
  already: (sc, b, s) => `Bag #${b.label} was already collected by ${nameOf(sc, b.student)} at ${fmtTime(s.at)}.`,
  closed: () => 'Pickup has closed.',
  with_rider: () => 'Record the handover first.',
  not_arrived: () => "The batch isn't at the gate yet.",
};

function lastScan({ v, sc }) {
  const s = v.scans.at(-1);
  if (!s || s.t < v.now - 2 * MIN) return '';
  const b = v.bags.find((x) => x.id === s.bagId);
  if (!b) return '';
  if (s.ok) return `<div class="r-result good" role="status">✓ Bag #${b.label} handed to ${nameOf(sc, b.student)} · ${fmtTime(s.t)}</div>`;
  return `<div class="r-result bad" role="status">${esc(SCAN_TEXT[s.reason]?.(sc, b, s) ?? 'Not handed over.')}</div>`;
}

function pad(ctx) {
  const { v, sc, state } = ctx;
  const b = padBag(state, v);
  const result = lastScan(ctx);
  if (!b) return result ? `<div class="r-box">${result}</div>` : '';
  const draft = state.bt.pinDraft;
  const shown = [0, 1, 2, 3].map((i) => `<span>${esc(draft[i] ?? '')}</span>`).join('');
  const keys = '1234567890'
    .split('')
    .map((k) => `<button data-action="bt-key" data-key="${k}">${k}</button>`)
    .join('');
  return `<div class="r-box pin-box"><div class="r-box-title">Enter the PIN ${nameOf(sc, b.student)} shows</div>
    <div class="small">Bag #${b.label} · ${b.qty} × ${esc(v.offer.dishName)} · ${fmtTime(b.slotAt)} slot</div>${badgeChip(b.badge)}
    <div class="pin-show" aria-label="PIN entered">${shown}</div>
    <div class="keypad">${keys}<button data-action="bt-key" data-key="del" aria-label="Delete">⌫</button>
    <button class="ok" data-action="bt-confirm" ${draft.length === 4 ? '' : 'disabled'}>OK</button></div>${result}</div>`;
}

function bagList(ctx) {
  const { v, sc, state } = ctx;
  const target = padBag(state, v);
  const canScan = v.transferAt && !v.endedAt;
  const groups = v.offer.slotTimes
    .map((t, i) => {
      const bags = v.bags.filter((b) => b.slot === i);
      if (!bags.length) return '';
      const rows = bags
        .map((b) => {
          const status = b.collectedAt
            ? `<div class="r-handed">Collected by ${nameOf(sc, b.student)} · ${fmtTime(b.collectedAt)}</div>`
            : b.notCollected
              ? `<div class="small bad">Not collected · kept by ${b.holder === 'attendant' ? ATTENDANT : 'the rider'}</div>`
              : '';
          const pick =
            canScan && !b.collectedAt && b !== target
              ? `<button class="btn btn-small r-enter" data-action="bt-pin-for" data-id="${esc(b.id)}">Enter PIN</button>`
              : '';
          return `<div class="r-bag bt-bag ${b.collectedAt ? 'done' : ''}"><div class="r-bag-head"><b>#${b.label} ${nameOf(sc, b.student)}</b><span class="muted small">${portions(b.qty)}</span></div>
            <div class="small muted">${esc(badgeLabel(b.badge))}</div>${status}${pick}</div>`;
        })
        .join('');
      return `<div class="r-box"><div class="r-box-title">${fmtTime(t)} slot · ${plural(bags.length, 'bag')}</div>${rows}</div>`;
    })
    .join('');
  return groups;
}

function idle(icon, title, line) {
  return `<div class="rider-idle"><div class="rider-idle-icon" aria-hidden="true">${icon}</div><p>${title}</p><p class="muted small">${line}</p></div>`;
}

export function renderGate(el, ctx) {
  const { v, campus, now } = ctx;
  const part = screen(el, 'bt-gate', GATE);
  const o = v.offer;
  const gate = esc(campus.gateName);
  const attendant = Boolean(v.transferAt);
  region(part('who'), `<div class="rider-badge">${attendant ? 'Attendant app · mock' : 'Rider app · mock'}</div>`);
  if (!o || v.outcome !== 'ran') {
    const [icon, title, line] = !o
      ? ['🛵', 'No batch yet', 'The kitchen hasn’t posted an offer.']
      : v.outcome === 'expired'
        ? ['🛵', 'No run tonight', `The batch expired at ${fmtTime(v.closedAt)}: below the minimum, so nothing was cooked.`]
        : v.ticket
          ? ['🛵', `Batch run: waiting for ${fmtTime(o.deadlineAt)}`, `The prep ticket is in. The bag count is final when reservations close.`]
          : ['🛵', 'No batch yet', `Runs only if ${o.min} portions are paid by ${fmtTime(o.deadlineAt)}.`];
    region(part('order'), idle(icon, title, line));
    for (const k of ['status', 'pad', 'list']) region(part(k), '');
    return;
  }
  const n = v.bags.length;
  region(
    part('order'),
    `<div class="r-order"><div class="r-order-id">Batch run · ${plural(n, 'bag')} · ${portions(v.ticket.qty)}</div>
      <div class="muted small">Partner kitchen → ${esc(meetingPoint(campus))}</div></div>`,
  );
  let status;
  if (!v.arrivedAt) {
    status = `<div class="r-status"><div class="r-status-title">Picking up ${plural(n, 'bag')}</div><div class="muted">Reach ${gate} by ${fmtTime(o.dropAt)}</div></div>`;
  } else if (!attendant) {
    status = `<div class="r-status"><div class="r-status-title">At ${gate}</div><div class="muted">Waiting ${fmtTimer(now - v.arrivedAt)} · simulated timer</div></div>
      <div class="r-box night"><div class="r-box-title">Hand over at</div><b>${esc(meetingPoint(campus))}</b>
      <div class="small">Give every bag to the attendant. Students collect from ${ATTENDANT} with their own bag PIN.</div>
      ${v.endedAt ? '' : `<button class="btn btn-primary wide bt-handover" data-action="bt-transfer">Hand over ${plural(n, 'bag')} to ${ATTENDANT}</button>`}</div>`;
  } else {
    const collected = v.bags.filter((b) => b.collectedAt).length;
    const riderMin = Math.round((v.transferAt - v.arrivedAt) / MIN);
    const head = v.endedAt
      ? [`Pickup closed at ${fmtTime(v.endedAt)}`, `${collected} of ${n} collected · ${n - collected} not collected, kept by ${ATTENDANT}`]
      : [`${ATTENDANT} · ${gate} attendant`, `${collected} of ${n} collected · on duty ${fmtTimer(now - v.transferAt)}`];
    status = `<div class="r-status"><div class="r-status-title">${head[0]}</div><div class="muted">${head[1]}</div>
      <div class="muted small">Rider: at the gate ${fmtTime(v.arrivedAt)}, handed over ${fmtTime(v.transferAt)}, left after ${riderMin} min</div></div>`;
  }
  region(part('status'), status);
  region(part('pad'), attendant && !v.endedAt ? pad(ctx) : '');
  region(part('list'), bagList(ctx));
}

// ---- Panel cards ------------------------------------------------------------------------------

/** The clock jumps, worked out from the offer (or the draft quote before posting). */
export function batchJumps(sc, v, quote) {
  const o = v.offer;
  const q = Object.keys(checkQuote(quote)).length ? null : quote;
  const deadline = o ? o.deadlineAt : q ? sc.at(q.deadline) : sc.at('17:00');
  const first = o ? o.slotTimes[0] : q ? sc.at(q.firstSlot) : sc.at('20:00');
  const close = o ? o.closeAt : null;
  return [
    { t: sc.at('11:55'), label: '11:55 AM', what: 'kitchen reads the board' },
    { t: deadline - 21 * MIN, label: fmtTime(deadline - 21 * MIN), what: 'before Meera reserves' },
    { t: deadline, label: fmtTime(deadline), what: 'reservations close' },
    { t: first - 15 * MIN, label: fmtTime(first - 15 * MIN), what: 'evening' },
    ...(close ? [{ t: close, label: fmtTime(close), what: 'pickup closes' }] : []),
  ];
}

export function btControls(ctx, scenarioSwitch) {
  const { state, clock, v, sc, now } = ctx;
  const speeds = [1, 10, 20, 40].map((s) => `<option value="${s}" ${s === clock.speed ? 'selected' : ''}>${s}×</option>`).join('');
  const runs = Object.entries(RUNS)
    .map(([k, r]) => `<option value="${k}" ${k === state.bt.run ? 'selected' : ''}>${esc(r.label)}</option>`)
    .join('');
  const issue = storyIssue(state.bt.quote);
  const jumps = batchJumps(sc, v, state.bt.quote)
    .map((j) => `<button class="btn btn-small" data-action="bt-jump" data-t="${j.t}" title="${esc(j.what)}" ${j.t > now ? '' : 'disabled'}>${j.label}</button>`)
    .join('');
  const open = v.phase === 'open';
  return `${scenarioSwitch}
    <div class="ctl-row">
      <button class="btn" data-action="${clock.running ? 'pause' : 'play'}">${clock.running ? '❚❚ Pause' : '▶ Play'}</button>
      <label class="speed">Speed <select data-change="speed">${speeds}</select></label>
      <button class="btn btn-ghost" data-action="reset">Reset</button></div>
    <button class="btn btn-primary wide" data-action="bt-story" ${issue ? 'disabled' : ''}>▶ Play: ${esc(RUNS[state.bt.run].label)}</button>
    ${issue ? `<p class="error small">${esc(issue)}</p>` : ''}
    <label class="check"><input type="checkbox" data-change="autopause" ${state.autoPause ? 'checked' : ''}> Pause at key moments</label>
    <label class="field bt-run"><span>Run</span><select data-change="bt-run">${runs}</select></label>
    <div class="field bt-jumps"><span>Jump to</span><div>${jumps}</div></div>
    <div class="divider"></div>
    <div class="bt-tests">
      <button class="btn btn-small" data-action="bt-fail" ${open && !v.failArmed ? '' : 'disabled'}>Fail next capture</button>
      <button class="btn btn-small" data-action="bt-replay" ${v.lastPaidRef ? '' : 'disabled'}>Replay last payment</button>
      <button class="btn btn-small" data-action="bt-add" ${open && v.counts.left > 0 ? '' : 'disabled'}>Add one reservation</button>
      <button class="btn btn-small" data-action="bt-race" ${open && v.counts.left > 0 ? '' : 'disabled'}>Race for the last portion</button></div>
    <p class="hint">The runs use the kitchen's quote on the middle phone, so a real quote (say 16 at ₹95) changes every run. Changing the run starts a new session; the session is saved in this browser.</p>`;
}

export function btLogCard({ v }) {
  const rows = [...v.log]
    .reverse()
    .slice(0, 80)
    .map((l) => {
      const who = l.seq != null ? `#${l.seq}` : l.src === 'sample' ? 'sample' : 'system';
      return `<li class="bt-log ${esc(l.outcome)}"><span class="bt-log-t">${fmtTime(l.t)}</span><span class="bt-log-who">${esc(who)}</span>
        <span>${esc(l.text)}${l.outcome !== 'applied' ? ` <em>${esc(l.outcome)}</em>` : ''}</span></li>`;
    })
    .join('');
  return `<div class="panel-title">Event log <span class="muted">newest first · ${v.log.length} entries</span></div>
    ${rows ? `<ol class="bt-logs">${rows}</ol>` : '<p class="small muted">Nothing yet.</p>'}
    <p class="fineprint">#n is the order your actions were recorded in: when two land in the same second, the lower number goes first. Payments are simulated.</p>`;
}

const OUTCOME = { ran: 'ran', expired: 'expired', open: 'open', 'not posted': 'not posted' };

export function btResultsCard({ state, v }) {
  const r = v.result;
  const o = v.offer;
  const now = o
    ? `<dl class="facts small"><dt>Demand</dt><dd>${r.requested} asked for ${esc(o.dishName)} · ${v.counts.reserved} reserved · ${v.counts.paidBuyers} paid (${r.requestersPaid} had asked, ${r.direct} didn't) · ${v.counts.notConverted} who asked ${v.phase === 'closed' ? "didn't pay" : "haven't paid yet"}</dd>
        <dt>Money</dt><dd>${rupees(r.gross)} captured · ${rupees(r.refunded)} refunded · ${rupees(r.net)} net</dd>
        <dt>Pickup</dt><dd>${v.outcome === 'ran' ? `${r.collected} of ${r.bags} bags collected` : '—'}</dd></dl>`
    : '<p class="small muted">No offer posted yet.</p>';
  const rows = state.btRuns
    .map(
      (x) => `<tr><td>${esc(RUNS[x.run]?.short ?? x.run)}</td><td>${OUTCOME[x.outcome] ?? esc(x.outcome)}</td><td>${x.portions} / ${x.min} @ ${rupees(x.price)}</td>
        <td>${rupees(x.net)}${x.refunded ? ` (${rupees(x.refunded)} refunded)` : ''}</td><td>${x.outcome === 'ran' ? `${x.collected}/${x.bags}` : '—'}</td></tr>`,
    )
    .join('');
  const table = rows
    ? `<table class="runs"><thead><tr><th>Run</th><th>Outcome</th><th>Portions</th><th>Net</th><th>Collected</th></tr></thead><tbody>${rows}</tbody></table>`
    : '';
  return `<div class="panel-title">Results${rows ? ' <button class="link-btn" data-action="bt-clear-runs">Clear</button>' : ''}</div>${now}${table}
    <p class="fineprint">Simulated: sample students, sample counts and simulated payments, not findings. Replace them with what the kitchen and hostel pilot measure.</p>`;
}
