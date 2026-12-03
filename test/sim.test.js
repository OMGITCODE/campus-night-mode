import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CAMPUS } from '../lib/campus.js';
import { MIN, todayAt } from '../public/js/time.js';
import { deriveSample, newSampleOrder } from '../public/js/sim.js';

// The demo story from the project brief: at 9:40 PM a Hostel B student orders
// from a place whose rider should reach the gate at 9:54 PM. Hostel B is a
// 12-minute walk from the gate. At 9:41 the kitchen update arrives.
const campus = DEFAULT_CAMPUS; // cutoff 10 PM, warning from 9:50 PM
const base = new Date(2026, 11, 3, 12, 0, 0).getTime();
const at = (hhmm) => todayAt(hhmm, 0, base);
const hostel = { id: 'B', name: 'Hostel B', walkMin: 12 };

function storyOrder(overrides = {}) {
  return newSampleOrder({
    placedAt: at('21:40'),
    restaurant: { name: 'Night Owl Biryani', etaTypical: 16 }, // 16 min to the door, 14 to the gate
    items: [],
    itemTotal: 0,
    nightMode: true,
    reminder: true,
    gateConfirmed: true,
    badge: { color: 'Blue', shape: 'triangle', number: 27 },
    campus,
    hostel,
    walkMin: 12,
    kitchen: 'late',
    ...overrides,
  });
}

const leave = (order, ts) => {
  order.leftAt = ts;
  order.leftWalkMin = order.walkMin;
};

test('at 9:40 the gate ETA is 9:54 and the plan is to leave at 9:42', () => {
  const d = deriveSample(storyOrder(), at('21:40'), campus);
  assert.equal(d.gateEta, at('21:54'));
  assert.equal(d.leaveAt, at('21:42'));
  assert.equal(d.alertActive, false);
});

test('kitchen delay: at 9:41 the ETA becomes 10:05 and the leave time moves to 9:53', () => {
  const order = storyOrder({ kitchen: 'late' });
  const d = deriveSample(order, at('21:41'), campus);
  assert.equal(d.gateEta, at('22:05'));
  assert.equal(d.etaChanged, true);
  assert.equal(d.leaveAt, at('21:53'));
  assert.equal(d.alertActive, false);
  assert.equal(deriveSample(order, at('21:53'), campus).alertActive, true);

  leave(order, at('21:53'));
  const end = deriveSample(order, at('22:30'), campus);
  assert.equal(end.handoffAt, at('22:05'));
  assert.deepEqual(end.result, { where: 'gate', expected: 'gate', riderWaitMin: 0, studentWaitMin: 0, calls: 0 });
});

test('kitchen finishes early: prompt at once, the rider stays at the locked gate and sees a 5-minute gap', () => {
  const order = storyOrder({ kitchen: 'early' });
  const d = deriveSample(order, at('21:41'), campus);
  assert.equal(d.gateEta, at('21:48'));
  assert.equal(d.alertActive, true);
  assert.equal(d.promptAt, at('21:41'));
  assert.equal(d.plan.earliestAtGate, at('21:53'));

  leave(order, at('21:41'));
  const waiting = deriveSample(order, at('21:50'), campus);
  assert.equal(waiting.gatePickup, true, '9:48 is before the 9:50 last entry, but the pickup was confirmed');
  assert.equal(waiting.riderPhase, 'at_gate');
  assert.equal(waiting.studentAtGate, at('21:53'));
  assert.equal(waiting.calls.length, 0);

  const end = deriveSample(order, at('22:30'), campus);
  assert.deepEqual(end.result, { where: 'gate', expected: 'gate', riderWaitMin: 5, studentWaitMin: 0, calls: 0 });
});

test('already walking when the kitchen runs late: the status stays "on my way" and the rider ETA is revised', () => {
  const order = storyOrder({ kitchen: 'late' });
  leave(order, at('21:40'));
  const d = deriveSample(order, at('21:45'), campus);
  assert.equal(d.studentPhase, 'walking');
  assert.equal(d.gateEta, at('22:05'));
  assert.equal(d.alertActive, false);
});

test('no ETA: no timed prompt until a fresh estimate arrives', () => {
  const order = storyOrder({ kitchen: 'gap' });
  const gap = deriveSample(order, at('21:43'), campus);
  assert.equal(gap.gateEta, null);
  assert.equal(gap.plan.state, 'no_eta');
  assert.equal(gap.alertActive, false);
  assert.equal(gap.gateExpected, true, 'the meeting point stays visible');

  const fresh = deriveSample(order, at('21:46'), campus);
  assert.equal(fresh.gateEta, at('22:00'));
  assert.equal(fresh.leaveAt, at('21:48'));
  assert.equal(deriveSample(order, at('21:48'), campus).alertActive, true);
});

test('ignoring the prompt means one call, then the rider sees the student coming', () => {
  const end = deriveSample(storyOrder(), at('22:30'), campus);
  assert.deepEqual(end.result, { where: 'gate', expected: 'gate', riderWaitMin: 13, studentWaitMin: 0, calls: 1 });
});

test('usual pickup (no timed reminder): same badge and landmark, but no prompt', () => {
  const order = storyOrder({ reminder: false });
  assert.equal(deriveSample(order, at('21:53'), campus).alertActive, false);
  assert.equal(order.badge.number, 27);
});

test('Night Mode off, kitchen late: an unexpected gate pickup, 13 minutes of waiting and 3 calls', () => {
  const order = storyOrder({ nightMode: false, gateConfirmed: false });
  const end = deriveSample(order, at('22:30'), campus);
  assert.equal(end.handoffAt, at('22:18'));
  assert.deepEqual(end.result, { where: 'gate', expected: 'hostel', riderWaitMin: 13, studentWaitMin: 0, calls: 3 });
});

test('Night Mode off, kitchen early: the rider gets in before 9:50 and delivers to the door', () => {
  const order = storyOrder({ nightMode: false, gateConfirmed: false, kitchen: 'early' });
  const end = deriveSample(order, at('22:30'), campus);
  assert.equal(end.handoffAt, at('21:48') + 2 * MIN);
  assert.equal(end.result.where, 'door');
});

test('an order that reaches the gate well before the last entry goes to the door', () => {
  const order = storyOrder({ placedAt: at('21:20'), gateConfirmed: false, kitchen: 'same' });
  const d = deriveSample(order, at('21:50'), campus);
  assert.equal(d.gatePickup, false);
  assert.equal(d.done, true);
  assert.equal(d.result.calls, 0);
});
