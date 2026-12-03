// Roommate pickup: the second Sample-data scenario.
//
// Two students order separately and both prepay. If both bags are due at the
// same gate within five minutes of each other, one of them (the collector) can
// offer to bring the other's bag back. The owner has to approve that order,
// the offer is capped at five minutes after the collector's rider reaches the
// gate, and the second bag needs its own single-use PIN.
//
// Everything here is a pure function of the scenario, a list of timestamped
// events and the current time. Replaying the same events always gives the same
// outcome, so a page refresh can't revive a pass that was used, cancelled or
// expired. The times are placeholders, like the rest of the simulation.

import { MIN } from './time.js';
import { assignBadge, leavePlan } from './nightmode.js';
import { SAMPLE_GATE_BADGES } from './sim.js';

export const CAP_MIN = 5;

// Seeded demo profiles. Rohan and Kabir share a room. Dev is a verified member
// of the same wing; Arjun lives in another wing; Sam hasn't been verified.
export const PEOPLE = {
  rohan: { id: 'rohan', name: 'Rohan', room: 'B-214', wing: 'B-2', verified: true, roommates: ['kabir'] },
  kabir: { id: 'kabir', name: 'Kabir', room: 'B-214', wing: 'B-2', verified: true, roommates: ['rohan'] },
  dev: { id: 'dev', name: 'Dev', room: 'B-221', wing: 'B-2', verified: true, roommates: [] },
  arjun: { id: 'arjun', name: 'Arjun', room: 'B-305', wing: 'B-3', verified: true, roommates: [] },
  sam: { id: 'sam', name: 'Sam', room: 'B-218', wing: 'B-2', verified: false, roommates: [] },
};

export const RUNS = {
  ontime: { label: 'Both bags on time', short: 'on time' },
  delayed: { label: 'Second bag delayed', short: 'delayed' },
  same: { label: 'One rider, both bags', short: 'one rider' },
};

export const PAYMENTS = {
  prepaid: 'Both prepaid',
  'kabir-cod': 'Kabir pays cash on delivery',
  'rohan-cod': 'Rohan pays cash on delivery',
};

// Single-use PINs for passes, in the order they're issued. None of them is a
// student's own delivery PIN.
const PASS_PINS = ['4821', '7306', '1958', '6043', '3179', '8502'];

const ACTIVE = new Set(['offered', 'approved']);
const isActive = (p) => Boolean(p && ACTIVE.has(p.stage));

/**
 * The demo scenario. `base` is today's cutoff (10 PM), and every time is
 * counted from it: Rohan's rider is due at 10:05, Kabir's at 10:07.
 */
export function buildScenario({ base, hostel, gate = 'Main Gate', run = 'ontime', payment = 'prepaid', wing = false }) {
  const runKey = RUNS[run] ? run : 'ontime';
  const walkMin = hostel.walkMin;
  const at = (m) => base + m * MIN;
  // Start a few minutes before the collector has to leave.
  const startAt = at(Math.min(-10, 5 - walkMin - 3));
  const plan = [
    { owner: 'rohan', code: 'SIM4417', restaurant: 'Night Owl Biryani', riderId: 'R1', eta: 5, pin: '5193', seed: 0 },
    { owner: 'kabir', code: 'SIM4452', restaurant: 'Gate 2 Rolls', riderId: runKey === 'same' ? 'R1' : 'R2', eta: runKey === 'same' ? 5 : 7, pin: '2640', seed: 5 },
    { owner: 'dev', code: 'SIM4468', restaurant: 'Midnight Paratha House', riderId: 'R3', eta: 9, pin: '3718', seed: 10 },
    { owner: 'arjun', code: 'SIM4471', restaurant: 'Gate 2 Rolls', riderId: 'R4', eta: 6, pin: '9052', seed: 3 },
    { owner: 'sam', code: 'SIM4489', restaurant: 'Night Owl Biryani', riderId: 'R5', eta: 8, pin: '6407', seed: 14 },
  ];
  const inUse = [...SAMPLE_GATE_BADGES];
  const orders = {};
  for (const p of plan) {
    const badge = assignBadge(inUse, p.seed);
    inUse.push(badge);
    orders[p.owner] = {
      id: p.owner, // one order per person in the demo
      owner: p.owner,
      code: p.code,
      restaurant: p.restaurant,
      riderId: p.riderId,
      hostelId: hostel.id,
      gate,
      prepaid: !(payment === `${p.owner}-cod`),
      pin: p.pin, // the student's own delivery PIN
      badge,
      etas: [{ at: startAt, eta: at(p.eta) }], // the gate ETA the app shows, from `at` onwards (null = no ETA)
      arriveAt: at(p.eta), // when the rider actually reaches the gate
    };
  }
  if (runKey === 'delayed') {
    orders.kabir.etas.push({ at: at(6), eta: at(20) });
    orders.kabir.arriveAt = at(20);
  }
  return {
    run: runKey,
    payment: PAYMENTS[payment] ? payment : 'prepaid',
    wing: Boolean(wing),
    base,
    startAt,
    gate,
    hostelId: hostel.id,
    hostelName: hostel.name,
    walkMin,
    collectorId: 'rohan',
    defaultOwnerId: 'kabir',
    people: PEOPLE,
    orders,
  };
}

// ---- ETAs and the five-minute cap ------------------------------------------------

function latest(list, t) {
  let found = null;
  for (const e of list) if (e.at <= t) found = e;
  return found;
}

/**
 * The gate ETA the app shows at time t (null while there's none). Once the
 * rider is at the gate, that is the ETA.
 */
export function etaAt(order, t) {
  if (t >= order.arriveAt) return order.arriveAt;
  return latest(order.etas, t)?.eta ?? null;
}

/** When the current ETA arrived. A rider reaching the gate counts as a fresh ETA. */
function etaSince(order, t) {
  const e = latest(order.etas, t);
  if (t >= order.arriveAt && e?.eta !== order.arriveAt) return Math.max(order.arriveAt, e?.at ?? -Infinity);
  return e?.at ?? null;
}

function lastKnownEta(order, t) {
  let eta = null;
  for (const e of order.etas) if (e.at <= t && e.eta != null) eta = e.eta;
  return eta;
}

/**
 * The latest time the second bag can be handed to the collector. Before the
 * collector's rider arrives it's provisional (that rider's ETA + 5); at arrival
 * it's fixed (arrival + 5) and no later ETA changes it.
 */
export function capDeadline(sc, t) {
  const A = sc.orders[sc.collectorId];
  if (t >= A.arriveAt) return { at: A.arriveAt + CAP_MIN * MIN, fixed: true };
  const eta = lastKnownEta(A, t);
  return eta == null ? null : { at: eta + CAP_MIN * MIN, fixed: false };
}

// ---- Who can be invited -----------------------------------------------------------

/**
 * Every other student with a bag at the gate, and whether the collector can
 * invite them right now. `reason` is null when they can.
 */
export function eligibility(sc, st, t, { ignorePairId = null } = {}) {
  const A = sc.orders[sc.collectorId];
  const me = sc.people[sc.collectorId];
  const active = st ? st.pairs.find((p) => isActive(p) && p.id !== ignorePairId) : null;
  const aEta = t >= A.arriveAt ? A.arriveAt : etaAt(A, t);
  const dl = capDeadline(sc, t);
  const collectorReason = !A.prepaid
    ? 'collector_cash'
    : st?.moves[sc.collectorId].walkbackAt != null
      ? 'collector_left'
      : active
        ? 'collector_busy'
        : null;
  return Object.values(sc.orders)
    .filter((o) => o.owner !== sc.collectorId)
    .map((o) => {
      const p = sc.people[o.owner];
      const roommate = me.roommates.includes(p.id);
      const eta = etaAt(o, t);
      let reason = null;
      if (!roommate && !sc.wing) reason = 'not_roommate';
      else if (!roommate && p.wing !== me.wing) reason = 'other_wing';
      else if (!roommate && !(p.verified && me.verified)) reason = 'unverified';
      else if (collectorReason) reason = collectorReason;
      else if (!o.prepaid) reason = 'cash';
      else if (o.hostelId !== A.hostelId || o.gate !== A.gate) reason = 'other_gate';
      else if (st?.bags[o.id].holder) reason = 'collected';
      else if (st?.moves[o.owner].leftAt != null) reason = 'on_the_way';
      else if (aEta == null || eta == null) reason = 'no_eta';
      else if (eta < aEta || eta > aEta + CAP_MIN * MIN || (dl?.fixed && t > dl.at)) reason = 'outside_window';
      return { personId: p.id, name: p.name, orderId: o.id, eta, roommate, wing: p.wing, verified: p.verified, ok: reason == null, reason };
    });
}

// ---- Replaying the events -----------------------------------------------------------

const EVENT_TYPES = new Set(['leave', 'offer', 'approve', 'decline', 'withdraw', 'cancel', 'confirm', 'walkback', 'received']);

function freshState(sc) {
  return {
    t: sc.startAt,
    pairs: [],
    bags: Object.fromEntries(Object.keys(sc.orders).map((id) => [id, { holder: null, handedAt: null, via: null, pairId: null, receivedAt: null }])),
    moves: Object.fromEntries(Object.keys(sc.people).map((id) => [id, { leftAt: null, walkbackAt: null }])),
    attempts: [],
    rejected: [],
  };
}

function activePair(st) {
  return st.pairs.find(isActive) ?? null;
}

function endPair(p, reason, at) {
  p.stage = 'ended';
  p.end = { reason, at };
}

function atGate(sc, st, who, t) {
  const m = st.moves[who];
  return m.leftAt != null && t >= m.leftAt + sc.walkMin * MIN && m.walkbackAt == null;
}

// Unpairs when the second bag's ETA moves past the cap, and expires an
// unredeemed pass at the fixed deadline even if no new ETA arrives. A pickup
// confirmed exactly at the deadline still counts, so expiry takes effect just
// after it.
function checkPair(sc, st, p, t) {
  if (!isActive(p) || st.bags[p.orderId].holder) return;
  const dl = capDeadline(sc, t);
  if (dl?.fixed && t > dl.at) return endPair(p, 'expired', dl.at);
  const bEta = etaAt(sc.orders[p.orderId], t);
  if (dl && bEta != null && bEta > dl.at) endPair(p, 'late', t);
}

// Works through every moment between st.t and `to` when the pair could change:
// ETA updates, rider arrivals and the expiry.
function advance(sc, st, to) {
  const p = activePair(st);
  if (p) {
    const A = sc.orders[sc.collectorId];
    const B = sc.orders[p.orderId];
    const points = [...A.etas.map((e) => e.at), ...B.etas.map((e) => e.at), A.arriveAt, B.arriveAt, A.arriveAt + CAP_MIN * MIN + 1]
      .filter((x) => x > st.t && x <= to)
      .sort((a, b) => a - b);
    for (const x of points) {
      checkPair(sc, st, p, x);
      if (!isActive(p)) break;
    }
  }
  st.t = Math.max(st.t, to);
}

function confirm(sc, st, e) {
  const record = (ok, reason, extra = {}) => {
    st.attempts.push({ t: e.t, orderId: e.orderId, riderId: e.riderId, ok, reason, ...extra });
  };
  const o = sc.orders[e.orderId];
  if (!o) return record(false, 'no_order');
  if (e.riderId !== o.riderId) return record(false, 'wrong_rider');
  if (e.t < o.arriveAt) return record(false, 'rider_not_here');
  const bag = st.bags[o.id];
  // Once a bag is handed over, the outcome never changes: repeat scans just report it.
  if (bag.holder) return record(false, 'already', { holder: bag.holder, at: bag.handedAt });
  const pin = String(e.pin ?? '');

  if (pin === o.pin) {
    if (!atGate(sc, st, o.owner, e.t)) return record(false, 'not_here', { who: o.owner });
    const p = activePair(st);
    if (p && p.orderId === o.id) endPair(p, 'owner_collected', e.t);
    Object.assign(bag, { holder: o.owner, handedAt: e.t, via: 'own' });
    return record(true, 'own', { holder: o.owner });
  }

  const p = [...st.pairs].reverse().find((x) => x.orderId === o.id && x.pin === pin);
  if (!p) return record(false, 'wrong_pin');
  if (p.stage !== 'approved') return record(false, p.end?.reason === 'expired' ? 'expired' : 'revoked');
  const dl = capDeadline(sc, e.t);
  if (dl?.fixed && e.t > dl.at) {
    endPair(p, 'expired', dl.at);
    return record(false, 'expired');
  }
  if (!atGate(sc, st, p.collector, e.t)) return record(false, 'not_here', { who: p.collector });
  p.stage = 'redeemed';
  p.redeemedAt = e.t;
  Object.assign(bag, { holder: p.collector, handedAt: e.t, via: 'pass', pairId: p.id });
  return record(true, 'pass', { holder: p.collector });
}

function apply(sc, st, e) {
  const reject = (reason) => st.rejected.push({ i: e.i, type: e.type, t: e.t, reason });
  const p = activePair(st);
  switch (e.type) {
    case 'leave': {
      const m = st.moves[e.who];
      if (!m || m.leftAt != null) return reject('already_left');
      // An owner who sets off to collect their own bag ends the offer or pass.
      if (p && p.owner === e.who) endPair(p, p.stage === 'approved' ? 'withdrawn' : 'declined', e.t);
      m.leftAt = e.t;
      return;
    }
    case 'offer': {
      if (p) return reject('collector_busy');
      const c = eligibility(sc, st, e.t).find((x) => x.personId === e.to);
      if (!c) return reject('unknown');
      if (!c.ok) return reject(c.reason);
      st.pairs.push({ id: st.pairs.length + 1, collector: sc.collectorId, owner: e.to, orderId: c.orderId, stage: 'offered', offeredAt: e.t, approvedAt: null, pin: null, redeemedAt: null, receivedAt: null, end: null });
      return;
    }
    case 'approve': {
      if (!p || p.owner !== e.by || p.stage !== 'offered') return reject('no_offer');
      // Consent is checked against the rules again at approval.
      const c = eligibility(sc, st, e.t, { ignorePairId: p.id }).find((x) => x.personId === p.owner);
      if (!c?.ok) {
        endPair(p, 'not_eligible', e.t);
        return reject(c?.reason ?? 'unknown');
      }
      p.stage = 'approved';
      p.approvedAt = e.t;
      p.pin = PASS_PINS[(p.id - 1) % PASS_PINS.length];
      return;
    }
    case 'decline':
    case 'withdraw':
      if (!p || p.owner !== e.by) return reject('no_offer');
      endPair(p, p.stage === 'approved' ? 'withdrawn' : 'declined', e.t);
      return;
    case 'cancel':
      if (!p || p.collector !== e.by) return reject('no_offer');
      endPair(p, 'cancelled', e.t);
      return;
    case 'confirm':
      confirm(sc, st, e);
      return;
    case 'walkback': {
      const m = st.moves[sc.collectorId];
      if (m.walkbackAt != null || st.bags[sc.collectorId].holder !== sc.collectorId) return reject('not_ready');
      // Heading back with a pass still open gives the bag back to its owner.
      if (p) endPair(p, 'cancelled', e.t);
      m.walkbackAt = e.t;
      return;
    }
    case 'received': {
      const done = [...st.pairs].reverse().find((x) => x.owner === e.by && x.stage === 'redeemed');
      const m = st.moves[sc.collectorId];
      if (!done || done.receivedAt != null || m.walkbackAt == null) return reject('not_ready');
      done.receivedAt = e.t;
      st.bags[done.orderId].receivedAt = e.t;
      return;
    }
    default:
      reject('unknown');
  }
}

/** Everything the three phones and the panel need at time `now`. */
export function deriveRoommate(sc, events, now) {
  const st = freshState(sc);
  const sorted = events
    .map((e, i) => ({ ...e, i }))
    .filter((e) => EVENT_TYPES.has(e.type) && Number.isFinite(e.t) && e.t <= now)
    .sort((a, b) => a.t - b.t || a.i - b.i);
  for (const e of sorted) {
    advance(sc, st, e.t);
    apply(sc, st, e);
  }
  advance(sc, st, now);
  return view(sc, st, now);
}

// ---- What the screens show ----------------------------------------------------------------

function person(sc, st, id, now, { held = false, resumeAt = null } = {}) {
  const o = sc.orders[id];
  const m = st.moves[id];
  const bag = st.bags[id];
  const walk = sc.walkMin * MIN;
  const atGateAt = m.leftAt != null ? m.leftAt + walk : null;
  const homeAt = m.walkbackAt != null ? m.walkbackAt + walk : null;
  const phase =
    m.leftAt == null ? 'in_hostel' : now < atGateAt ? 'walking' : m.walkbackAt == null ? 'at_gate' : now < homeAt ? 'walking_back' : 'home';
  const eta = etaAt(o, now);
  const since = etaSince(o, now);
  // The walking reminder: on hold while someone else holds a pass for this bag.
  // When it comes back, a leave time that has already passed prompts at once.
  let plan = null;
  let promptAt = null;
  if (phase === 'in_hostel' && !held && !bag.holder) {
    plan = leavePlan(eta, sc.walkMin, now);
    if (plan.state === 'leave_now') promptAt = Math.max(plan.leaveAt, since ?? -Infinity, resumeAt ?? -Infinity);
  }
  const firstEta = o.etas[0]?.eta ?? null;
  return {
    id,
    name: sc.people[id].name,
    orderId: o.id,
    eta,
    etaSince: since,
    firstEta,
    etaChanged: eta != null && firstEta != null && eta !== firstEta,
    phase,
    leftAt: m.leftAt,
    atGateAt,
    walkbackAt: m.walkbackAt,
    homeAt,
    held,
    plan,
    alertActive: plan?.state === 'leave_now',
    promptAt,
    walkProgress: phase === 'walking' ? (now - m.leftAt) / walk : phase === 'walking_back' ? (now - m.walkbackAt) / walk : null,
  };
}

function ridersView(sc, st, orders, now) {
  const ids = [...new Set(orders.map((o) => o.riderId))];
  return ids.map((id) => {
    const carried = orders.filter((o) => o.riderId === id);
    const arriveAt = Math.max(...carried.map((o) => o.arriveAt));
    const handed = carried.map((o) => st.bags[o.id].handedAt);
    // The rider's timer ends at the gate, after the last bag they carry is handed over.
    const leftAt = handed.every((h) => h != null) ? Math.max(...handed) : null;
    const phase = now < arriveAt ? 'to_gate' : leftAt == null ? 'at_gate' : 'left';
    return {
      id,
      number: Number(id.slice(1)),
      orderIds: carried.map((o) => o.id),
      arriveAt,
      eta: etaAt(carried[0], now),
      phase,
      leftAt,
      waitMs: now < arriveAt ? 0 : Math.max(0, (leftAt ?? now) - arriveAt),
    };
  });
}

function view(sc, st, now) {
  const A = sc.orders[sc.collectorId];
  const pair = st.pairs.at(-1) ?? null;
  const B = sc.orders[pair?.owner ?? sc.defaultOwnerId];
  const held = Boolean(pair && (pair.stage === 'approved' || pair.stage === 'redeemed'));
  const resumeAt = pair?.stage === 'ended' && pair.approvedAt != null ? pair.end.at : null;
  const collector = person(sc, st, A.owner, now);
  const owner = person(sc, st, B.owner, now, { held, resumeAt });
  const riders = ridersView(sc, st, [A, B], now);
  const deadline = capDeadline(sc, now);

  // Projected handoff times, shown to the owner with the invitation.
  let projected = null;
  if (isActive(pair) && owner.eta != null) {
    const collectorAtGate = collector.atGateAt ?? now + sc.walkMin * MIN;
    const gateAt = Math.max(owner.eta, collectorAtGate);
    const ownBagAt = collector.eta != null ? Math.max(collector.eta, collectorAtGate) : gateAt;
    projected = { gateAt, hostelAt: Math.max(gateAt, ownBagAt) + sc.walkMin * MIN };
  }

  const aBag = st.bags[A.id];
  const bBag = st.bags[B.id];
  const paired = bBag.via === 'pass';
  const done = aBag.holder != null && (paired ? bBag.receivedAt != null : bBag.holder === B.owner);
  const lastEnd = [...st.pairs].reverse().find((p) => p.end)?.end.reason ?? null;
  const result = done
    ? {
        run: sc.run,
        payment: sc.payment,
        wing: sc.wing,
        ownerName: sc.people[B.owner].name,
        outcome: paired ? 'shared' : st.pairs.length ? lastEnd : 'solo',
        paired,
        gateTrips: paired ? 1 : 2,
        soloTrips: 2,
        collectorExtraMin: paired ? Math.max(0, bBag.handedAt - aBag.handedAt) / MIN : 0,
        riderWaits: riders.map((r) => ({ number: r.number, min: r.waitMs / MIN })),
      }
    : null;

  const lastAttempt = (orderId) => [...st.attempts].reverse().find((a) => a.orderId === orderId) ?? null;
  return {
    now,
    A,
    B,
    pair,
    pairs: st.pairs,
    deadline,
    collector,
    owner,
    riders,
    bags: st.bags,
    attempts: st.attempts,
    rejected: st.rejected,
    lastAttempt,
    candidates: eligibility(sc, st, now),
    projected,
    done,
    doneAt: done ? Math.max(aBag.handedAt, paired ? bBag.receivedAt : bBag.handedAt) : null,
    result,
  };
}

// ---- The autopilot story ---------------------------------------------------------------------

/**
 * The "Play" steps for a run. `pin` is 'own' (the owner's delivery PIN) or
 * 'pass' (the current pass), resolved when the step runs. `note` names the
 * caption to pause on.
 */
export function storyPlan(sc) {
  const sec = 1000;
  const A = sc.orders[sc.collectorId];
  const B = sc.orders[sc.defaultOwnerId];
  const walk = sc.walkMin * MIN;
  const leaveA = etaAt(A, sc.startAt) - walk; // Rohan's reminder
  const steps = [
    { at: sc.startAt + 2 * sec, note: 'intro' },
    { at: leaveA, ui: { sheet: true }, note: 'offer' },
    { at: leaveA + 10 * sec, ui: { sheet: false }, events: [{ type: 'leave', who: 'rohan' }, { type: 'offer', to: 'kabir' }] },
    { at: leaveA + MIN, events: [{ type: 'approve', by: 'kabir' }], note: 'approved' },
    { at: A.arriveAt + 10 * sec, ui: { draft: { orderId: A.id, pin: 'own' } } },
    { at: A.arriveAt + 20 * sec, events: [{ type: 'confirm', orderId: A.id, riderId: A.riderId, pin: 'own' }], note: 'own' },
  ];
  if (sc.run === 'same') {
    const t = A.arriveAt + 30 * sec;
    steps.push(
      { at: t, ui: { draft: { orderId: B.id, pin: 'pass' } } },
      { at: t + 10 * sec, events: [{ type: 'confirm', orderId: B.id, riderId: B.riderId, pin: 'pass' }], note: 'pass' },
      { at: t + 20 * sec, events: [{ type: 'walkback', by: 'rohan' }] },
      { at: t + 20 * sec + walk, events: [{ type: 'received', by: 'kabir' }] },
    );
  } else if (sc.run === 'delayed') {
    const leaveB = B.arriveAt - walk;
    steps.push(
      { at: sc.base + 6 * MIN + 10 * sec, events: [{ type: 'walkback', by: 'rohan' }] },
      { at: leaveB + 5 * sec, events: [{ type: 'leave', who: 'kabir' }] },
      { at: B.arriveAt + 15 * sec, ui: { draft: { orderId: B.id, pin: 'own' } } },
      { at: B.arriveAt + 25 * sec, events: [{ type: 'confirm', orderId: B.id, riderId: B.riderId, pin: 'own' }] },
    );
  } else {
    steps.push(
      { at: B.arriveAt + 10 * sec, ui: { draft: { orderId: B.id, pin: 'pass' } } },
      { at: B.arriveAt + 20 * sec, events: [{ type: 'confirm', orderId: B.id, riderId: B.riderId, pin: 'pass' }], note: 'pass' },
      { at: B.arriveAt + 30 * sec, events: [{ type: 'walkback', by: 'rohan' }] },
      { at: B.arriveAt + 30 * sec + walk, events: [{ type: 'received', by: 'kabir' }] },
    );
  }
  return steps;
}

/** Turns 'own' / 'pass' into the actual PIN at the time the step runs. */
export function resolvePin(sc, d, orderId, pin) {
  if (pin === 'own') return sc.orders[orderId].pin;
  if (pin === 'pass') return d.pair?.orderId === orderId ? d.pair.pin ?? '' : '';
  return String(pin ?? '');
}

// ---- Saving the session ----------------------------------------------------------------------

export const SESSION_KEY = 'campus-night-mode.roommate.v1';

/** `base` is the cutoff the times were counted from, so a session saved on another day can be moved to today. */
export function packSession({ run, payment, wing, pick, events, now, base = null }) {
  return JSON.stringify({ v: 1, run, payment, wing, pick, events, now, base });
}

const ID = /^[a-z0-9-]{1,20}$/i;

/** Reads a saved session, dropping anything malformed. Returns null if unusable. */
export function unpackSession(text) {
  let s;
  try {
    s = JSON.parse(text);
  } catch {
    return null;
  }
  if (!s || s.v !== 1 || !Array.isArray(s.events) || !Number.isFinite(s.now)) return null;
  const okId = (v) => v == null || (typeof v === 'string' && ID.test(v));
  const events = s.events
    .filter(
      (e) =>
        e &&
        EVENT_TYPES.has(e.type) &&
        Number.isFinite(e.t) &&
        ['who', 'to', 'by', 'orderId', 'riderId'].every((k) => okId(e[k])) &&
        (e.pin == null || (typeof e.pin === 'string' && /^\d{0,8}$/.test(e.pin))),
    )
    .slice(0, 200)
    .map((e) => ({ ...e }));
  // The clock never goes back before something that already happened.
  const now = Math.max(s.now, ...events.map((e) => e.t));
  return {
    run: RUNS[s.run] ? s.run : 'ontime',
    payment: PAYMENTS[s.payment] ? s.payment : 'prepaid',
    wing: s.wing === true,
    pick: typeof s.pick === 'string' && PEOPLE[s.pick] ? s.pick : 'kabir',
    events,
    now,
    base: Number.isFinite(s.base) ? s.base : null,
  };
}
