// Campus Menu by Request, the third Sample story. Students request a Sunday
// dish for free, a kitchen answers with a price and a minimum batch, students
// reserve portions for a pickup slot they see before paying, and the kitchen
// gets one prep ticket once enough simulated payments succeed. The batch then
// goes to the gate, where Night Mode's walking reminder and landmark take over.
//
// deriveBatch() works everything out from the scenario, a numbered event log
// and the clock, so the three phones always agree, and a refresh or a jump
// forward rebuilds the same ledger. Payments are simulated throughout.

import { MIN, fmtTime, todayAt } from './time.js';
import { assignBadge, leavePlan, seedFrom } from './nightmode.js';

export const SESSION_KEY = 'campus-night-mode.batch.v1';
export const BAGS_PER_SLOT = 8;
export const SLOT_GAP_MIN = 15;
export const DROP_BEFORE_MIN = 5; // the batch reaches the gate this long before the first slot
export const CLOSE_AFTER_MIN = 15; // pickup closes this long after the last slot starts
export const DAY_START = '09:00';

export const DISHES = {
  litti: { name: 'Litti chokha', portion: 'Two litti and chokha' },
  chole: { name: 'Chole bhature', portion: 'Two bhature and chole' },
  biryani: { name: 'Veg biryani', portion: 'One bowl with raita' },
};

export const DEFAULT_QUOTE = Object.freeze({
  dish: 'litti',
  portion: DISHES.litti.portion,
  price: 89,
  min: 20,
  max: 30,
  perBuyer: 4,
  reason: 'Sample reason: 20 portions is the smallest batch worth one cooking run and one trip to the gate. Replace it with the kitchen’s own words.',
  deadline: '17:00',
  firstSlot: '20:00',
  slots: 4,
});

export const RUNS = {
  fills: { label: "Meera's story: the batch fills", short: 'fills' },
  short: { label: 'Alternate ending: one short', short: 'one short' },
  failfill: { label: 'Check: a capture fails, the gap fills', short: 'fail, filled' },
  failstay: { label: 'Check: a capture fails, the gap stays', short: 'fail, short' },
};

export const MEERA = 'meera';
export const AISHA = 'aisha';
export const ATTENDANT = 'Ravi';

// Sample students. Aisha is first, so she always lands in the first slot.
const POOL_NAMES = [
  'Aisha', 'Vikram', 'Sneha', 'Karan', 'Pooja', 'Nikhil', 'Isha', 'Rohit', 'Tanvi', 'Siddharth', 'Neha', 'Aditya',
  'Kavya', 'Manav', 'Riya', 'Harsh', 'Diya', 'Yash', 'Shreya', 'Varun', 'Nisha', 'Akash', 'Tara', 'Kunal',
  'Ira', 'Dhruv', 'Simran', 'Parth', 'Anjali', 'Rehan', 'Lavanya', 'Mihir', 'Zoya', 'Gautam', 'Bhavna', 'Ishaan',
];
// Who asks for what on Sunday morning (by position in the pool). With Meera,
// 22 students ask for litti chokha, 9 for chole bhature and 6 for veg biryani.
// Positions 5 and 10 reserve later without having asked: they join directly.
const REQUESTS = {
  litti: [0, 1, 2, 3, 4, 6, 7, 8, 9, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22],
  chole: [5, 10, 14, 18, 23, 24, 25, 26, 27],
  biryani: [3, 8, 28, 29, 30, 31],
};

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const toMin = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};
const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;
const sum = (list) => list.reduce((n, r) => n + r.qty, 0);
const ACTIVE = new Set(['held', 'paid']);

/**
 * The day's people and the background requests. `run` picks which ending the
 * sample students play out; `quiet` (for tests) leaves out their reservations.
 */
export function buildBatch({ base, campus, run = 'fills', quiet = false }) {
  const day = todayAt('00:00', 0, base);
  const at = (hhmm, plusMin = 0) => todayAt(hhmm, plusMin, day);
  const longest = [...campus.hostels].sort((a, b) => b.walkMin - a.walkMin)[0];
  const hostelFor = (id) => campus.hostels.find((h) => h.id === id) ?? longest;
  const person = (id, name, hostelId) => {
    const h = hostelFor(hostelId);
    return { id, name, hostelId: h.id, hostelName: h.name, walkMin: h.walkMin };
  };
  const people = { [MEERA]: person(MEERA, 'Meera', 'B') };
  const pool = POOL_NAMES.map((name, i) => {
    const id = name.toLowerCase();
    people[id] = person(id, name, i % 2 === 0 ? 'B' : 'A');
    return id;
  });
  const requests = [];
  for (const [dish, positions] of Object.entries(REQUESTS)) {
    for (const i of positions) {
      // Spread over 9:01–11:29 AM.
      requests.push({ type: 'request', t: at(DAY_START, ((i * 37 + dish.length * 53) % 149) + 1), student: pool[i], dish });
    }
  }
  requests.sort((a, b) => a.t - b.t);
  return {
    day,
    at,
    run: RUNS[run] ? run : 'fills',
    quiet: Boolean(quiet), // tests: the sample students only send requests
    people,
    pool,
    requests,
    startAt: at(DAY_START),
    gate: campus.gateName,
    landmark: campus.landmark,
  };
}

// ---- The kitchen's quote ----------------------------------------------------------------

/** Problems with a quote, by field. An empty object means it can be posted. */
export function checkQuote(q) {
  const errors = {};
  const int = (v) => Number.isInteger(v);
  if (!q || typeof q !== 'object') return { dish: 'No quote.' };
  if (!DISHES[q.dish]) errors.dish = 'Pick one of the requested dishes.';
  if (typeof q.portion !== 'string' || !q.portion.trim() || q.portion.length > 60) errors.portion = 'Describe one portion (up to 60 characters).';
  if (!int(q.price) || q.price < 1 || q.price > 5000) errors.price = 'Enter a whole number of rupees from 1 to 5,000.';
  if (!int(q.min) || q.min < 1) errors.min = 'The minimum must be a whole number, 1 or more.';
  if (!int(q.max) || q.max < 1 || q.max > 64) errors.max = 'The maximum must be a whole number from 1 to 64.';
  else if (int(q.min) && q.min > q.max) errors.max = 'The maximum must be at least the minimum.';
  if (!int(q.perBuyer) || q.perBuyer < 1 || q.perBuyer > 10) errors.perBuyer = 'Allow 1 to 10 portions per student.';
  if (!int(q.slots) || q.slots < 1 || q.slots > 8) errors.slots = 'Use 1 to 8 pickup slots.';
  else if (int(q.max) && q.slots * BAGS_PER_SLOT < q.max) {
    errors.slots = `${q.slots} slots hold ${q.slots * BAGS_PER_SLOT} bags, fewer than ${q.max} one-portion buyers.`;
  }
  if (typeof q.reason !== 'string' || q.reason.length > 240) errors.reason = 'Keep the reason under 240 characters.';
  if (!HHMM.test(q.deadline ?? '')) errors.deadline = 'Use a time like 17:00.';
  if (!HHMM.test(q.firstSlot ?? '')) errors.firstSlot = 'Use a time like 20:00.';
  if (!errors.deadline && !errors.firstSlot) {
    if (toMin(q.deadline) <= toMin(DAY_START)) errors.deadline = 'Reservations must close after 9 AM.';
    else if (toMin(q.deadline) > toMin(q.firstSlot) - DROP_BEFORE_MIN - 30) errors.deadline = 'Close reservations at least 35 minutes before the first slot.';
    if (!errors.slots && toMin(q.firstSlot) + (q.slots - 1) * SLOT_GAP_MIN + CLOSE_AFTER_MIN >= 24 * 60) errors.firstSlot = 'The last slot must end before midnight.';
  }
  return errors;
}

/** Why the scripted runs can't use this quote, or null if they can. */
export function storyIssue(q) {
  if (Object.keys(checkQuote(q)).length) return 'Fix the kitchen quote first.';
  if (q.min < 3 || q.min > 32) return 'The scripted runs need a minimum from 3 to 32.';
  if (q.perBuyer < 2) return 'The scripted runs need at least 2 portions per student (Meera reserves 2).';
  if (toMin(q.deadline) < toMin('13:00')) return 'The scripted runs post at noon, so reservations must close at 1 PM or later.';
  return null;
}

/** The offer as posted: terms frozen, times on the story day. */
export function offerFrom(q, sc) {
  const slotTimes = Array.from({ length: q.slots }, (_, i) => sc.at(q.firstSlot, i * SLOT_GAP_MIN));
  return {
    dish: q.dish,
    dishName: DISHES[q.dish].name,
    portion: q.portion.trim(),
    price: q.price,
    min: q.min,
    max: q.max,
    perBuyer: q.perBuyer,
    reason: q.reason.trim(),
    slots: q.slots,
    deadlineAt: sc.at(q.deadline),
    slotTimes,
    dropAt: slotTimes[0] - DROP_BEFORE_MIN * MIN,
    closeAt: slotTimes.at(-1) + CLOSE_AFTER_MIN * MIN,
    gate: sc.gate,
    landmark: sc.landmark,
  };
}

// ---- What the sample students do -------------------------------------------------------

/** The sample reservations for a run: up to five students take 2 portions, the rest 1. */
export function seededReservations(sc, offer, run = sc.run) {
  const target = offer.min - (run === 'short' ? 3 : 2);
  const list = [];
  let portions = 0;
  let doubles = 0;
  for (let i = 0; portions < target && i < sc.pool.length; i++) {
    let qty = doubles < 5 && i % 2 === 1 && offer.perBuyer >= 2 ? 2 : 1;
    if (portions + qty > target) qty = 1;
    if (qty === 2) doubles++;
    list.push({ student: sc.pool[i], qty });
    portions += qty;
  }
  return list;
}

/** Everything the sample students do, built from the posted offer. Requests after the offer is posted are dropped. */
function backgroundEvents(sc, post) {
  const out = sc.requests.filter((r) => !post || r.t < post.t).map((r) => ({ ...r }));
  if (!post || sc.quiet) return out;
  const { offer, t: postT } = post;
  const seeded = seededReservations(sc, offer);
  let start = postT + 10 * MIN;
  let end = offer.deadlineAt - 25 * MIN;
  if (end < start) {
    start = postT + 1000;
    end = Math.max(start, postT + (offer.deadlineAt - postT) / 2);
  }
  seeded.forEach((s, i) => {
    const t = seeded.length > 1 ? start + Math.round((end - start) * (i / (seeded.length - 1)) / 1000) * 1000 : start;
    out.push({ type: 'reserve', t, student: s.student, qty: s.qty, resId: `r-${s.student}` });
  });
  if (sc.run === 'failfill' || sc.run === 'failstay') {
    // A one-portion student's card will fail when payments are taken.
    const victim = [...seeded].reverse().find((s) => s.qty === 1) ?? seeded.at(-1);
    out.push({ type: 'failNext', t: Math.min(postT + 5 * MIN, start - 1000), student: victim?.student ?? null });
  }
  if (sc.run === 'failfill') {
    const next = sc.pool[seeded.length];
    out.push({ type: 'reserve', t: offer.deadlineAt - 8 * MIN, student: next, qty: 1, resId: `r-${next}` });
  }
  return out;
}

// ---- The ledger ------------------------------------------------------------------------------

const byOrder = (a, b) => a.t - b.t || a.ord - b.ord;

/** The first post that can be accepted: valid terms, before its own deadline. */
function findPost(sc, events) {
  const seen = new Set();
  for (const e of events) {
    if (seen.has(e.id)) continue;
    seen.add(e.id);
    if (e.type !== 'post') continue;
    if (Object.keys(checkQuote(e.quote)).length) continue;
    const offer = offerFrom(e.quote, sc);
    if (offer.deadlineAt > e.t) return { t: e.t, offer };
  }
  return null;
}

/**
 * Everything the phones and panel show at `now`.
 * Events: { id, seq, t, type, ... } with type one of
 *   request {student, dish} · post {quote} · reserve {resId, student, qty, slot}
 *   cancel {resId, student} · failNext {student?} · payment {ref}
 *   transfer {} · scan {bagId, pin}
 * They're applied in time order, ties broken by sequence number. The scheduled
 * moments (the reservation deadline, the drop at the gate, the pickup close)
 * come from the offer and the clock, so each happens once however you get there.
 */
export function deriveBatch(sc, events, now) {
  const user = events
    .filter((e) => e.t <= now)
    .map((e) => ({ ...e, src: 'user', ord: 1e6 + (Number.isFinite(e.seq) ? e.seq : 0) }))
    .sort(byOrder);
  const post = findPost(sc, user);
  const bg = backgroundEvents(sc, post)
    .map((e, i) => ({ ...e, id: `bg-${i}`, src: 'sample', ord: i }))
    .filter((e) => e.t <= now);
  const queue = [...user, ...bg].sort(byOrder);
  const L = newLedger(sc);
  const sched = [];
  let qi = 0;
  for (;;) {
    const e = queue[qi];
    let si = -1;
    for (let i = 0; i < sched.length; i++) {
      const s = sched[i];
      if (s.t > now) continue;
      if (si < 0 || s.t < sched[si].t || (s.t === sched[si].t && s.ord < sched[si].ord)) si = i;
    }
    const s = si >= 0 ? sched[si] : null;
    if (!e && !s) break;
    // A scheduled moment goes first when times tie: at exactly 5 PM the close
    // comes before any reservation stamped 5 PM.
    if (s && (!e || s.t <= e.t)) {
      sched.splice(si, 1);
      runScheduled(L, s, sched);
    } else {
      qi++;
      apply(L, e, sched);
    }
  }
  return view(L, sc, now);
}

function newLedger(sc) {
  return {
    sc,
    offer: null,
    postedAt: null,
    phase: 'requests', // requests → open → closed
    requests: new Map(), // dish → Map(student → time)
    res: [],
    seen: new Set(),
    captureStarted: false,
    captureAt: null,
    failArm: null,
    ticket: null,
    outcome: null, // 'ran' | 'expired'
    closedAt: null,
    payments: [],
    refunds: [],
    bags: [],
    arrivedAt: null,
    transferAt: null,
    endedAt: null,
    log: [],
    attempts: [],
    scans: [],
  };
}

const nameOf = (L, id) => L.sc.people[id]?.name ?? id;
const fmt = (t) => fmtTime(t);
const active = (L) => L.res.filter((r) => ACTIVE.has(r.status));
const held = (L) => sum(L.res.filter((r) => r.status === 'held'));
const paid = (L) => sum(L.res.filter((r) => r.status === 'paid'));
const studentActive = (L, id) => L.res.filter((r) => r.student === id && ACTIVE.has(r.status));

function slotUse(L) {
  const use = Array(L.offer.slots).fill(0);
  const counted = new Set();
  for (const r of active(L)) {
    if (counted.has(r.student)) continue;
    counted.add(r.student);
    use[r.slot]++;
  }
  return use;
}

function firstFree(L) {
  const i = slotUse(L).findIndex((n) => n < BAGS_PER_SLOT);
  return i < 0 ? null : i;
}

function log(L, e, outcome, text, reason = null) {
  L.log.push({ t: e.t, seq: e.src === 'user' ? e.seq ?? null : null, src: e.src ?? 'system', type: e.type ?? e.kind, outcome, text, reason });
}

function apply(L, e, sched) {
  if (L.seen.has(e.id)) {
    log(L, e, 'ignored', `Event ${e.id} arrived again: already applied, nothing changes`, 'repeat_id');
    return;
  }
  L.seen.add(e.id);
  switch (e.type) {
    case 'request':
      return request(L, e);
    case 'post':
      return postOffer(L, e, sched);
    case 'reserve':
      return reserve(L, e);
    case 'cancel':
      return cancel(L, e);
    case 'failNext':
      return failNext(L, e);
    case 'payment':
      return replayPayment(L, e);
    case 'transfer':
      return transfer(L, e, sched);
    case 'scan':
      return scan(L, e);
    default:
      return log(L, e, 'ignored', `Unknown event ${e.type}`, 'unknown');
  }
}

function request(L, e) {
  const dish = DISHES[e.dish];
  if (!dish) return log(L, e, 'refused', 'Request for an unknown dish', 'unknown_dish');
  if (L.phase !== 'requests') return log(L, e, 'refused', `${nameOf(L, e.student)} asked for ${dish.name}: the offer is already posted`, 'board_closed');
  const m = L.requests.get(e.dish) ?? new Map();
  if (m.has(e.student)) return log(L, e, 'ignored', `${nameOf(L, e.student)} already asked for ${dish.name}`, 'already_requested');
  m.set(e.student, e.t);
  L.requests.set(e.dish, m);
  log(L, e, 'applied', `${nameOf(L, e.student)} asked for ${dish.name} · free, no hold`);
}

function postOffer(L, e, sched) {
  if (L.offer) return log(L, e, 'refused', 'An offer is already posted: its terms are frozen for this run', 'already_posted');
  const errors = checkQuote(e.quote);
  if (Object.keys(errors).length) return log(L, e, 'refused', `Offer not posted: ${Object.values(errors)[0]}`, 'invalid');
  const o = offerFrom(e.quote, L.sc);
  if (o.deadlineAt <= e.t) return log(L, e, 'refused', `Offer not posted: its ${fmt(o.deadlineAt)} deadline has passed`, 'past_deadline');
  L.offer = o;
  L.postedAt = e.t;
  L.phase = 'open';
  sched.push({ kind: 'close', t: o.deadlineAt, ord: 0 }, { kind: 'drop', t: o.dropAt, ord: 1 }, { kind: 'end', t: o.closeAt, ord: 2 });
  const asked = L.requests.get(o.dish)?.size ?? 0;
  log(L, e, 'applied', `Kitchen posted ${o.dishName} · ${inr(o.price)} all-in · minimum ${o.min}, maximum ${o.max} · ${asked} who asked are notified`);
}

function reserve(L, e) {
  const o = L.offer;
  const who = nameOf(L, e.student);
  const refuse = (reason, text, info = {}) => {
    L.attempts.push({ t: e.t, student: e.student, kind: 'reserve', ok: false, reason, qty: e.qty, ...info });
    log(L, e, 'refused', text, reason);
  };
  if (!o) return refuse('not_open', `${who} tried to reserve: no offer posted yet`);
  if (L.phase === 'closed') return refuse('closed', `${who} tried to reserve at ${fmt(e.t)}: reservations closed at ${fmt(o.deadlineAt)}`);
  if (!Number.isInteger(e.qty) || e.qty < 1) return refuse('bad_qty', `${who}: not a valid quantity`);
  if (L.res.some((r) => r.id === e.resId)) return refuse('repeat', `${who}: reservation ${e.resId} already exists`);
  const mine = sum(studentActive(L, e.student));
  if (mine + e.qty > o.perBuyer) {
    return refuse('limit', `${who} asked for ${e.qty}: the limit is ${o.perBuyer} per student (has ${mine})`, { allowed: Math.max(0, o.perBuyer - mine) });
  }
  const left = o.max - sum(active(L));
  if (left <= 0) return refuse('sold_out', `${who} asked for ${e.qty}: sold out`);
  if (e.qty > left) return refuse('only_left', `${who} asked for ${e.qty}: only ${left} left, so the request is refused in full`, { left });
  let slot = studentActive(L, e.student)[0]?.slot ?? null; // more portions go in the same bag
  if (slot == null) {
    if (e.slot != null) {
      if (!Number.isInteger(e.slot) || e.slot < 0 || e.slot >= o.slots) return refuse('bad_slot', `${who}: not a pickup slot`);
      if (slotUse(L)[e.slot] >= BAGS_PER_SLOT) {
        const next = firstFree(L);
        return refuse('slot_full', `${who}: the ${fmt(o.slotTimes[e.slot])} slot filled before approval`, { slot: e.slot, next });
      }
      slot = e.slot;
    } else {
      slot = firstFree(L);
    }
    if (slot == null) return refuse('no_slot', `${who}: every pickup slot is full`);
  }
  const r = { id: e.resId, student: e.student, qty: e.qty, slot, t: e.t, n: L.res.length, status: 'held', src: e.src };
  L.res.push(r);
  L.attempts.push({ t: e.t, student: e.student, kind: 'reserve', ok: true, resId: r.id, qty: e.qty });
  log(L, e, 'applied', `${who} reserved ${e.qty} · ${fmt(o.slotTimes[slot])} slot · ${inr(e.qty * o.price)} ${L.captureStarted ? 'charged now' : 'held'}`);
  if (L.captureStarted) {
    capture(L, r, e);
  } else if (held(L) + paid(L) >= o.min) {
    L.captureStarted = true;
    L.captureAt = e.t;
    log(L, { t: e.t, src: 'system', type: 'capture' }, 'applied', `${held(L)} portions held, minimum ${o.min} reached: taking every held payment`);
    for (const h of L.res.filter((x) => x.status === 'held')) capture(L, h, e);
  }
  checkTicket(L, e.t);
}

function capture(L, r, e) {
  const o = L.offer;
  const amount = r.qty * o.price;
  const ref = `pay-${r.id}`;
  const sys = { t: e.t, src: 'system', type: 'capture' };
  if (L.failArm && (L.failArm.student == null || L.failArm.student === r.student)) {
    L.failArm = null;
    r.status = 'failed';
    r.failedAt = e.t;
    L.payments.push({ ref, resId: r.id, student: r.student, qty: r.qty, amount, t: e.t, ok: false });
    log(L, sys, 'applied', `Payment failed · ${nameOf(L, r.student)} · ${inr(amount)} · ${r.qty} ${r.qty === 1 ? 'portion' : 'portions'} freed`);
    return;
  }
  r.status = 'paid';
  r.paidAt = e.t;
  r.ref = ref;
  L.payments.push({ ref, resId: r.id, student: r.student, qty: r.qty, amount, t: e.t, ok: true });
  log(L, sys, 'applied', `Payment ${ref} · ${nameOf(L, r.student)} · ${inr(amount)} captured`);
}

function checkTicket(L, t) {
  const n = paid(L);
  if (!L.ticket && n >= L.offer.min) {
    L.ticket = { issuedAt: t, qty: n, frozenAt: null };
    log(L, { t, src: 'system', type: 'ticket' }, 'applied', `Prep ticket issued · ${n} paid portions`);
  } else if (L.ticket && !L.ticket.frozenAt && L.ticket.qty !== n) {
    L.ticket.qty = n;
    L.ticket.updatedAt = t;
    log(L, { t, src: 'system', type: 'ticket' }, 'applied', `Same prep ticket updated · ${n} paid portions`);
  }
}

function cancel(L, e) {
  const r = L.res.find((x) => x.id === e.resId && x.student === e.student);
  const refuse = (reason, text) => {
    L.attempts.push({ t: e.t, student: e.student, kind: 'cancel', ok: false, reason, resId: e.resId });
    log(L, e, 'refused', text, reason);
  };
  if (!r) return refuse('no_reservation', 'Cancel: no such reservation');
  if (L.phase === 'closed') return refuse('closed', `${nameOf(L, r.student)} tried to cancel: reservations are closed`);
  if (r.status !== 'held' || L.captureStarted) return refuse('capture_started', `${nameOf(L, r.student)} tried to cancel: payment was already taken`);
  r.status = 'cancelled';
  r.cancelledAt = e.t;
  L.attempts.push({ t: e.t, student: e.student, kind: 'cancel', ok: true, resId: r.id });
  log(L, e, 'applied', `${nameOf(L, r.student)} cancelled ${r.qty} · hold released, slot freed`);
}

function failNext(L, e) {
  if (L.phase !== 'open') return log(L, e, 'refused', 'Fail next capture: reservations are not open', 'not_open');
  L.failArm = { student: e.student ?? null };
  log(L, e, 'applied', e.student ? `Test setup: ${nameOf(L, e.student)}'s card will fail when payment is taken` : 'Test control: the next payment capture will fail');
}

function replayPayment(L, e) {
  const p = L.payments.find((x) => x.ref === e.ref);
  if (p) {
    log(L, e, 'ignored', `Payment ${e.ref} arrived again: already ${p.ok ? 'captured' : 'failed'} at ${fmt(p.t)}, no new charge or ticket`, 'duplicate_payment');
  } else {
    log(L, e, 'ignored', `Payment ${e.ref ?? '?'}: no capture was requested, ignored`, 'no_capture');
  }
}

function transfer(L, e, sched) {
  if (L.outcome !== 'ran') return log(L, e, 'refused', 'Handover: there is no batch to hand over', 'no_batch');
  if (L.endedAt) return log(L, e, 'refused', 'Handover: pickup has closed', 'closed');
  if (!L.arrivedAt) return log(L, e, 'refused', 'Handover: the batch has not reached the gate yet', 'not_arrived');
  if (L.transferAt) return log(L, e, 'ignored', `Handover already recorded at ${fmt(L.transferAt)}`, 'already');
  L.transferAt = e.t;
  for (const b of L.bags) if (b.collectedAt == null) b.holder = 'attendant';
  log(L, e, 'applied', `Rider handed ${L.bags.length} bags to ${ATTENDANT} at ${L.offer.gate}`);
  // The other sample students collect during their slots. One never turns up.
  if (L.sc.quiet) return;
  const others = L.bags.filter((b) => b.student !== MEERA);
  const noShow = [...others].reverse().find((b) => b.student !== AISHA);
  for (const b of others) {
    if (b === noShow) continue;
    const t = Math.max(b.slotAt + (1 + (b.label % 5)) * MIN, e.t + MIN);
    if (t < L.offer.closeAt) sched.push({ kind: 'sample-scan', t, ord: 10 + b.label, bagId: b.id });
  }
}

function scan(L, e) {
  const b = L.bags.find((x) => x.id === e.bagId);
  const refuse = (outcome, reason, text, info = {}) => {
    L.scans.push({ t: e.t, bagId: e.bagId, ok: false, reason, ...info });
    log(L, e, outcome, text, reason);
  };
  if (!b) return refuse('refused', 'no_bag', 'PIN entered for a bag that is not in this batch');
  if (L.endedAt) return refuse('refused', 'closed', `Bag #${b.label}: pickup closed at ${fmt(L.endedAt)}`);
  if (!L.arrivedAt) return refuse('refused', 'not_arrived', `Bag #${b.label}: the batch hasn't reached the gate yet`);
  if (!L.transferAt) return refuse('refused', 'with_rider', `Bag #${b.label}: still with the rider. Record the handover to ${ATTENDANT} first`);
  if (b.collectedAt != null) {
    return refuse('ignored', 'already', `Bag #${b.label} scanned again: already collected by ${nameOf(L, b.student)} at ${fmt(b.collectedAt)}`, { at: b.collectedAt });
  }
  if (String(e.pin ?? '') !== b.pin) return refuse('refused', 'wrong_pin', `Bag #${b.label}: wrong PIN, the bag stays with ${ATTENDANT}`);
  b.collectedAt = e.t;
  b.holder = 'student';
  L.scans.push({ t: e.t, bagId: b.id, ok: true });
  log(L, e, 'applied', `Bag #${b.label} collected by ${nameOf(L, b.student)} · ${b.qty} ${b.qty === 1 ? 'portion' : 'portions'}`);
}

function runScheduled(L, s) {
  const o = L.offer;
  const sys = { t: s.t, src: 'system', type: s.kind };
  if (s.kind === 'close') {
    L.phase = 'closed';
    L.closedAt = s.t;
    if (L.ticket) {
      L.outcome = 'ran';
      L.ticket.frozenAt = s.t;
      packBags(L);
      log(L, sys, 'applied', `Reservations closed · ticket frozen at ${L.ticket.qty} portions · ${L.bags.length} bags labelled by slot`);
    } else {
      L.outcome = 'expired';
      const atClose = paid(L) + held(L);
      let released = 0;
      for (const r of L.res) {
        if (r.status === 'held') {
          r.status = 'released';
          r.releasedAt = s.t;
          released += r.qty;
        } else if (r.status === 'paid') {
          r.status = 'refunded';
          r.refundedAt = s.t;
          const amount = r.qty * o.price;
          L.refunds.push({ ref: `refund-${r.id}`, resId: r.id, student: r.student, amount, t: s.t });
          log(L, sys, 'applied', `Refund ${inr(amount)} · ${nameOf(L, r.student)}`);
        }
      }
      log(L, sys, 'applied', `Batch expired at ${atClose}/${o.min}: ${released} held portions released, ${L.refunds.length} refunds, no prep ticket`);
    }
  } else if (s.kind === 'drop') {
    if (L.outcome !== 'ran') return;
    L.arrivedAt = s.t;
    for (const b of L.bags) b.holder = 'rider';
    log(L, sys, 'applied', `The rider reached ${o.gate} with ${L.bags.length} bags`);
  } else if (s.kind === 'end') {
    L.endedAt = s.t;
    if (L.outcome !== 'ran') return;
    const left = L.bags.filter((b) => b.collectedAt == null);
    for (const b of left) b.notCollected = true;
    log(L, sys, 'applied', `Pickup closed · ${left.length} ${left.length === 1 ? 'bag' : 'bags'} not collected${left.length ? `, kept by ${left[0].holder === 'attendant' ? ATTENDANT : 'the rider'}` : ''} · no automatic refund`);
  } else if (s.kind === 'sample-scan') {
    const b = L.bags.find((x) => x.id === s.bagId);
    if (!b || b.collectedAt != null) return;
    scan(L, { t: s.t, src: 'sample', type: 'scan', bagId: b.id, pin: b.pin });
  }
}

/** One labelled bag per paid student, in slot order, each with its own PIN and badge. */
function packBags(L) {
  const o = L.offer;
  const byStudent = new Map();
  for (const r of L.res) {
    if (r.status !== 'paid') continue;
    const b = byStudent.get(r.student) ?? { student: r.student, qty: 0, slot: r.slot, first: r.n };
    b.qty += r.qty;
    byStudent.set(r.student, b);
  }
  const inUse = [];
  L.bags = [...byStudent.values()]
    .sort((a, b) => a.slot - b.slot || a.first - b.first)
    .map((b, i) => {
      const badge = assignBadge(inUse, seedFrom(b.student) + i);
      inUse.push(badge);
      return {
        id: `bag-${b.student}`,
        label: i + 1,
        student: b.student,
        qty: b.qty,
        slot: b.slot,
        slotAt: o.slotTimes[b.slot],
        pin: String(1000 + ((seedFrom(`${b.student}|${o.dish}`) * 7919) % 9000)),
        badge,
        holder: 'kitchen',
        collectedAt: null,
        notCollected: false,
      };
    });
}

// ---- What the screens read -----------------------------------------------------------------

function view(L, sc, now) {
  const o = L.offer;
  const act = o ? active(L) : [];
  const board = Object.entries(DISHES).map(([id, d]) => ({ id, name: d.name, students: [...(L.requests.get(id)?.keys() ?? [])] }));
  const requesters = new Set(o ? board.find((d) => d.id === o.dish).students : []);
  const paidStudents = new Set(L.payments.filter((p) => p.ok).map((p) => p.student));
  const requestersPaid = [...paidStudents].filter((s) => requesters.has(s)).length;
  const gross = L.payments.filter((p) => p.ok).reduce((n, p) => n + p.amount, 0);
  const refunded = L.refunds.reduce((n, r) => n + r.amount, 0);
  const counts = {
    held: held(L),
    paid: paid(L),
    active: sum(act),
    left: o ? o.max - sum(act) : null,
    buyers: new Set(act.map((r) => r.student)).size,
    requested: requesters.size,
    reserved: new Set(L.res.map((r) => r.student)).size,
    paidBuyers: paidStudents.size,
    captured: L.payments.filter((p) => p.ok).reduce((n, p) => n + p.qty, 0),
    requestersPaid,
    direct: paidStudents.size - requestersPaid,
    notConverted: requesters.size - requestersPaid,
  };
  const done = L.outcome === 'expired' || (L.outcome === 'ran' && L.endedAt != null);
  const lastPaid = [...L.payments].reverse().find((p) => p.ok) ?? null;
  const v = {
    now,
    sc,
    offer: o,
    postedAt: L.postedAt,
    phase: L.phase,
    board,
    counts,
    money: { gross, refunded, net: gross - refunded },
    captureStarted: L.captureStarted,
    captureAt: L.captureAt,
    failArmed: Boolean(L.failArm),
    ticket: L.ticket,
    outcome: L.outcome,
    closedAt: L.closedAt,
    res: L.res,
    payments: L.payments,
    refunds: L.refunds,
    lastPaidRef: lastPaid?.ref ?? null,
    bags: L.bags,
    arrivedAt: L.arrivedAt,
    transferAt: L.transferAt,
    endedAt: L.endedAt,
    slotUse: o ? slotUse(L) : [],
    firstFree: o ? firstFree(L) : null,
    log: L.log,
    attempts: L.attempts,
    scans: L.scans,
    done,
    doneAt: done ? (L.outcome === 'expired' ? L.closedAt : L.endedAt) : null,
  };
  v.result = resultOf(v);
  return v;
}

/** The numbers for the results card. */
export function resultOf(v) {
  const o = v.offer;
  return {
    run: v.sc.run,
    min: o?.min ?? null,
    price: o?.price ?? null,
    outcome: v.outcome ?? (o ? 'open' : 'not posted'),
    portions: v.ticket ? v.ticket.qty : v.counts.captured,
    buyers: v.outcome === 'ran' ? v.bags.length : v.counts.paidBuyers,
    requested: v.counts.requested,
    requestersPaid: v.counts.requestersPaid,
    direct: v.counts.direct,
    gross: v.money.gross,
    refunded: v.money.refunded,
    net: v.money.net,
    bags: v.bags.length,
    collected: v.bags.filter((b) => b.collectedAt != null).length,
    tickets: v.ticket ? 1 : 0,
  };
}

/** One student's side: their reservations, bag, slot and walking reminder. */
export function studentState(v, id) {
  const p = v.sc.people[id];
  const res = v.res.filter((r) => r.student === id);
  const activeRes = res.filter((r) => ACTIVE.has(r.status));
  const bag = v.bags.find((b) => b.student === id) ?? null;
  const slot = bag ? bag.slot : activeRes[0]?.slot ?? null;
  const slotAt = slot != null && v.offer ? v.offer.slotTimes[slot] : null;
  const plan = bag && bag.collectedAt == null && !v.endedAt ? leavePlan(bag.slotAt, p.walkMin, v.now) : null;
  const lastAttempt = [...v.attempts].reverse().find((a) => a.student === id) ?? null;
  return {
    ...p,
    requested: v.board.filter((d) => d.students.includes(id)).map((d) => d.id),
    res,
    activeRes,
    qty: sum(activeRes),
    paidQty: sum(res.filter((r) => r.status === 'paid')),
    slot,
    slotAt,
    bag,
    plan,
    alertActive: plan?.state === 'leave_now',
    lastAttempt,
  };
}

/** What a student would get if they reserved `qty` now: the slot, walk and leave time they see before approving. */
export function previewReserve(v, id, qty) {
  const o = v.offer;
  if (!o) return { ok: false, reason: 'not_open' };
  if (v.phase === 'closed') return { ok: false, reason: 'closed' };
  const s = studentState(v, id);
  if (s.qty + qty > o.perBuyer) return { ok: false, reason: 'limit', allowed: Math.max(0, o.perBuyer - s.qty) };
  const left = o.max - v.counts.active;
  if (left <= 0) return { ok: false, reason: 'sold_out' };
  if (qty > left) return { ok: false, reason: 'only_left', left };
  const slot = s.slot ?? v.firstFree;
  if (slot == null) return { ok: false, reason: 'no_slot' };
  const slotAt = o.slotTimes[slot];
  return {
    ok: true,
    slot,
    slotAt,
    walkMin: s.walkMin,
    leaveAt: slotAt - s.walkMin * MIN,
    total: qty * o.price,
    chargedNow: v.captureStarted,
    keepsSlot: s.slot != null,
  };
}

/** The bag a scan should be for (the chosen one, or the first still waiting). */
export function bagFor(v, id) {
  return v.bags.find((b) => b.id === id) ?? null;
}

// ---- The scripted runs ---------------------------------------------------------------------

/**
 * Autopilot steps for a run. Each step is { at, events?, ui?, note?, jump?, end? }.
 * Markers the app fills in when the step runs: reserve slot 'preview' (the slot
 * Meera was shown), scan pin 'own' (her bag's PIN), payment ref 'last'.
 */
export function storyPlan(sc, quote) {
  const o = offerFrom(quote, sc);
  const run = sc.run;
  const k = seededReservations(sc, o, run).length;
  const sec = 1000;
  const meeraAt = o.deadlineAt - 20 * MIN;
  const steps = [
    { at: sc.at(DAY_START) + 5 * sec, note: 'intro' },
    { at: sc.at(DAY_START) + 10 * sec, jump: sc.at('09:29', 0) + 50 * sec },
    { at: sc.at('09:30'), events: [{ type: 'request', student: MEERA, dish: o.dish }], note: 'requested' },
    { at: sc.at('09:30') + 10 * sec, jump: sc.at('11:55') },
    { at: sc.at('11:55') + 5 * sec, note: 'demand' },
    { at: sc.at('12:00'), events: [{ type: 'post', quote: { ...quote } }], note: 'posted' },
    { at: sc.at('12:00') + 10 * sec, jump: meeraAt - MIN },
    { at: meeraAt - MIN + 5 * sec, ui: { sheet: 2, tab: MEERA }, note: 'preview' },
    {
      at: meeraAt,
      events: [{ type: 'reserve', student: MEERA, qty: 2, slot: 'preview', resId: 'meera-1' }],
      ui: { sheet: null },
      note: run === 'fills' ? 'ticket' : run === 'short' ? 'held' : 'failed',
    },
  ];
  if (run === 'failfill') {
    steps.push(
      { at: meeraAt + 10 * sec, jump: o.deadlineAt - 8 * MIN },
      { at: o.deadlineAt - 8 * MIN + 5 * sec, note: 'filled' },
      { at: o.deadlineAt - 7 * MIN, events: [{ type: 'payment', ref: 'last' }], note: 'replay' },
      { at: o.deadlineAt - 7 * MIN + 10 * sec, jump: o.deadlineAt },
      { at: o.deadlineAt + 5 * sec, note: 'closed', end: true },
    );
  } else if (run !== 'fills') {
    steps.push({ at: meeraAt + 10 * sec, jump: o.deadlineAt }, { at: o.deadlineAt + 5 * sec, note: 'closed', end: true });
  } else {
    const slotAt = o.slotTimes[Math.floor(k / BAGS_PER_SLOT)];
    const leaveAt = slotAt - sc.people[MEERA].walkMin * MIN;
    const aishaLeave = o.slotTimes[0] - sc.people[AISHA].walkMin * MIN;
    const evening = Math.min(aishaLeave, o.dropAt, leaveAt) - MIN;
    steps.push(
      { at: meeraAt + 10 * sec, jump: o.deadlineAt },
      { at: o.deadlineAt + 5 * sec, note: 'closed' },
      { at: o.deadlineAt + 15 * sec, jump: evening },
    );
    if (aishaLeave < leaveAt) steps.push({ at: aishaLeave + 5 * sec, ui: { tab: AISHA }, note: 'aisha' });
    steps.push(
      { at: o.dropAt + 5 * sec, ui: { tab: MEERA }, note: 'drop' },
      { at: o.dropAt + 2 * MIN, events: [{ type: 'transfer' }], note: 'transfer' },
      { at: Math.max(leaveAt, o.dropAt + 2 * MIN) + 10 * sec, ui: { tab: MEERA }, note: 'reminder' },
      { at: Math.max(leaveAt, o.dropAt + 2 * MIN) + 20 * sec, jump: slotAt },
      { at: slotAt + 10 * sec, events: [{ type: 'scan', student: MEERA, pin: 'own' }], note: 'collected' },
      { at: slotAt + MIN, events: [{ type: 'scan', student: MEERA, pin: 'own' }], note: 'repeat', end: true },
    );
  }
  return steps.sort((a, b) => a.at - b.at);
}

// ---- Saving in the browser ------------------------------------------------------------------

const TYPES = new Set(['request', 'post', 'reserve', 'cancel', 'failNext', 'payment', 'transfer', 'scan']);
const ID = /^[a-z0-9-]{1,48}$/i;
const okId = (v) => v == null || (typeof v === 'string' && ID.test(v));

/** Keeps only the quote fields, with numbers as numbers. */
export function cleanQuote(q) {
  const num = (v) => (typeof v === 'number' ? v : Number.parseInt(String(v ?? ''), 10));
  const str = (v, max) => String(v ?? '').slice(0, max);
  return {
    dish: DISHES[q?.dish] ? q.dish : DEFAULT_QUOTE.dish,
    portion: str(q?.portion, 60),
    price: num(q?.price),
    min: num(q?.min),
    max: num(q?.max),
    perBuyer: num(q?.perBuyer),
    reason: str(q?.reason, 240),
    deadline: str(q?.deadline, 5),
    firstSlot: str(q?.firstSlot, 5),
    slots: num(q?.slots),
  };
}

/** `day` is the story day's midnight, so a session saved on another day can be moved to today. */
export function packSession({ run, quote, events, seq, now, day }) {
  return JSON.stringify({ v: 1, run, quote, events, seq, now, day });
}

/** Reads a saved session, dropping anything malformed. Returns null if unusable. */
export function unpackSession(text) {
  let s;
  try {
    s = JSON.parse(text);
  } catch {
    return null;
  }
  if (!s || s.v !== 1 || !Array.isArray(s.events) || !Number.isFinite(s.now) || !Number.isFinite(s.day)) return null;
  const events = s.events
    .filter(
      (e) =>
        e &&
        TYPES.has(e.type) &&
        Number.isFinite(e.t) &&
        Number.isInteger(e.seq) &&
        okId(e.id) &&
        e.id != null &&
        ['student', 'resId', 'ref', 'bagId'].every((k) => okId(e[k])) &&
        (e.dish == null || DISHES[e.dish]) &&
        (e.qty == null || (Number.isInteger(e.qty) && e.qty >= 1 && e.qty <= 64)) &&
        (e.slot == null || (Number.isInteger(e.slot) && e.slot >= 0 && e.slot < 8)) &&
        (e.pin == null || (typeof e.pin === 'string' && /^\d{0,8}$/.test(e.pin))),
    )
    .slice(0, 400)
    .map((e) => (e.type === 'post' ? { ...e, quote: cleanQuote(e.quote) } : { ...e }));
  const seq = Math.max(Number.isInteger(s.seq) ? s.seq : 0, ...events.map((e) => e.seq + 1));
  // The clock never goes back before something that already happened.
  const now = Math.max(s.now, ...events.map((e) => e.t));
  return { run: RUNS[s.run] ? s.run : 'fills', quote: cleanQuote(s.quote), events, seq, now, day: s.day };
}
