// Simulation used in Sample mode: one order, a kitchen update, a rider, a
// student and the campus gate rule.
//
// Everything is worked out from the order and the current (demo) time, so the
// story replays the same way every time. The timings below are placeholders:
// replace them with what you measure at your gate.

import { MIN } from './time.js';
import { afterLastEntry, leavePlan } from './nightmode.js';

export const SIM = {
  etaUpdateMin: 1, // the kitchen's update reaches the app this long after the order
  rideMin: 6, // restaurant to the campus gate
  callEveryMin: 5, // a waiting rider calls again this often
  answerMin: 1, // after the first call, the student needs this long to set off
};

// What happens in the kitchen. The new gate ETA is shown from 1 minute after
// the order; in "ETA drops out" there's no ETA for a few minutes first.
export const KITCHEN = {
  late: { label: 'Runs late (+11 min)', shiftMin: 11, word: 'is running late' },
  early: { label: 'Finishes early (−6 min)', shiftMin: -6, word: 'finished early' },
  same: { label: 'No change', shiftMin: 0, word: 'is on time' },
  gap: { label: 'ETA drops out for 5 min (+6 min)', shiftMin: 6, gapMin: 5, word: 'is running late' },
};

// Other riders already waiting at the booth in the demo, so the badges differ.
export const SAMPLE_GATE_BADGES = [
  { color: 'Orange', shape: 'circle', number: 14 },
  { color: 'Green', shape: 'square', number: 52 },
];

const roundMin = (ts) => Math.round(ts / MIN) * MIN;

export function newSampleOrder({ placedAt, restaurant, items, itemTotal, nightMode, reminder, gateConfirmed, badge, campus, hostel, walkMin, kitchen }) {
  return {
    kind: 'sample',
    id: `SIM${Math.floor(1000 + Math.random() * 9000)}`,
    placedAt,
    restaurantName: restaurant.name,
    items,
    itemTotal,
    nightMode,
    reminder: nightMode && reminder, // the timed walking reminder (off = usual pickup)
    gateConfirmed: Boolean(nightMode && gateConfirmed), // confirmed at checkout: the pickup stays at the gate
    badge: nightMode ? badge : null,
    hostelId: hostel.id,
    hostelName: hostel.name,
    walkMin,
    // The gate ETA shown when the order is placed (the checkout estimate).
    firstGateEta: roundMin(placedAt + ((restaurant.etaTypical ?? 30) - campus.riderGateToHostelMin) * MIN),
    gateToHostelMin: campus.riderGateToHostelMin,
    kitchen: KITCHEN[kitchen] ? kitchen : 'same',
    leftAt: null, // set when the student taps "I'm on my way"
    leftWalkMin: null,
  };
}

/** Everything the screens need about a sample order at time `now`. */
export function deriveSample(order, now, campus) {
  const k = KITCHEN[order.kitchen] ?? KITCHEN.same;
  const updateAt = order.placedAt + SIM.etaUpdateMin * MIN;
  const freshEtaAt = updateAt + (k.gapMin ?? 0) * MIN;
  const riderAtGate = order.firstGateEta + k.shiftMin * MIN;
  const pickupAt = Math.max(order.placedAt + 2 * MIN, riderAtGate - SIM.rideMin * MIN);

  // What the app believes right now. Null while there's no ETA.
  let gateEta = order.firstGateEta;
  if (now >= updateAt) gateEta = now >= freshEtaAt || now >= riderAtGate ? riderAtGate : null;
  const etaChanged = gateEta != null && gateEta !== order.firstGateEta;
  const lastKnownEta = gateEta ?? order.firstGateEta;

  // A confirmed gate pickup stays at the gate even if the rider turns up early.
  const gateExpected = order.gateConfirmed || afterLastEntry(lastKnownEta, campus);
  const gatePickup = order.gateConfirmed || order.leftAt != null || afterLastEntry(riderAtGate, campus);
  const expected = order.gateConfirmed ? 'gate' : 'hostel'; // what the student expected when paying

  const riderProgress = now < pickupAt ? 0 : Math.min(1, (now - pickupAt) / Math.max(1, riderAtGate - pickupAt));
  const base = {
    firstGateEta: order.firstGateEta,
    riderAtGate,
    pickupAt,
    gateEta,
    etaChanged,
    etaUpdateAt: updateAt, // when the kitchen update reaches the app
    etaArrivedAt: freshEtaAt, // when the current (new) ETA arrived; later than etaUpdateAt if the ETA dropped out
    kitchenWord: k.word,
    gateExpected,
    gatePickup,
    locked: order.gateConfirmed,
    riderProgress,
  };

  if (!gatePickup) {
    // The rider reaches campus before the last entry time and delivers to the door.
    const deliveredAt = riderAtGate + order.gateToHostelMin * MIN;
    const done = now >= deliveredAt;
    return {
      ...base,
      deliveredAt,
      done,
      riderPhase: now < pickupAt ? 'to_restaurant' : now < riderAtGate ? 'to_campus' : done ? 'handed_over' : 'to_hostel',
      studentPhase: done ? 'collected' : 'in_hostel',
      reminderOn: false,
      plan: null,
      leaveAt: null,
      promptAt: null,
      alertActive: false,
      leftAt: null,
      studentAtGate: null,
      handoffAt: deliveredAt,
      calls: [],
      ringing: null,
      studentProgress: 0,
      result: done ? { where: 'door', expected, riderWaitMin: 0, studentWaitMin: 0, calls: 0 } : null,
    };
  }

  // Gate pickup. The student leaves when they tap "I'm on my way", or about a
  // minute after the rider's first call if they never did.
  const autoLeave = riderAtGate + SIM.answerMin * MIN;
  const leftAt = order.leftAt ?? (now >= autoLeave ? autoLeave : null);
  const walkMin = order.leftWalkMin ?? order.walkMin;
  const studentAtGate = leftAt != null ? leftAt + walkMin * MIN : null;
  const handoffAt = studentAtGate != null ? Math.max(riderAtGate, studentAtGate) : null;
  const done = handoffAt != null && now >= handoffAt;

  // The timed reminder: leave time = gate ETA − walk, recalculated whenever the
  // ETA changes. With no ETA there's no timed prompt. If the leave time has
  // already passed when a new ETA arrives, the prompt goes out at once.
  const reminderOn = Boolean(order.reminder && gateExpected);
  const plan = reminderOn && leftAt == null ? leavePlan(gateEta, order.walkMin, now) : null;
  const alertActive = plan?.state === 'leave_now';
  const etaSince = now >= freshEtaAt ? freshEtaAt : order.placedAt; // when the current ETA arrived
  const promptAt = alertActive ? Math.max(etaSince, plan.leaveAt) : null;

  // A waiting rider calls, then calls again every few minutes. With Night Mode
  // the rider can see the student is on the way, so there's no need to call.
  const calls = [];
  for (let t = riderAtGate; t <= now && (handoffAt == null || t < handoffAt); t += SIM.callEveryMin * MIN) {
    const riderSeesStudentComing = order.nightMode && leftAt != null && leftAt <= t;
    if (!riderSeesStudentComing) calls.push(t);
  }
  const ringing = done ? null : calls.find((t) => now >= t && now < t + MIN) ?? null;

  const studentPhase =
    leftAt == null || now < leftAt ? 'in_hostel' : now < studentAtGate ? 'walking' : done ? 'collected' : 'at_gate';
  const riderPhase = now < pickupAt ? 'to_restaurant' : now < riderAtGate ? 'to_campus' : done ? 'handed_over' : 'at_gate';
  const studentProgress =
    leftAt == null || now < leftAt ? 0 : Math.min(1, (now - leftAt) / Math.max(1, studentAtGate - leftAt));

  return {
    ...base,
    deliveredAt: handoffAt,
    done,
    riderPhase,
    studentPhase,
    reminderOn,
    plan,
    leaveAt: plan?.leaveAt ?? null,
    promptAt,
    alertActive,
    leftAt,
    leftAfterCall: order.leftAt == null && leftAt != null,
    studentAtGate,
    handoffAt,
    calls,
    ringing,
    studentProgress,
    result: done
      ? {
          where: 'gate',
          expected,
          riderWaitMin: (handoffAt - riderAtGate) / MIN,
          studentWaitMin: (handoffAt - studentAtGate) / MIN,
          calls: calls.length,
        }
      : null,
  };
}
