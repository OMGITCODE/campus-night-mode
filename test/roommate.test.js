import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildScenario,
  deriveRoommate,
  eligibility,
  capDeadline,
  storyPlan,
  resolvePin,
  packSession,
  unpackSession,
} from '../public/js/roommate.js';

// Rohan and Kabir share a room in Hostel B, a 12-minute walk from the gate.
// The cutoff is 10 PM. Rohan's rider is due at 10:05 PM, Kabir's at 10:07 PM.
const at = (h, m, s = 0) => new Date(2026, 11, 3, h, m, s).getTime();
const base = at(22, 0);
const hostel = { id: 'B', name: 'Hostel B', walkMin: 12 };
const make = (opts = {}) => buildScenario({ base, hostel, ...opts });

const ROHAN_PIN = '5193';
const KABIR_PIN = '2640';
const FIRST_PASS = '4821';
const SECOND_PASS = '7306';

const leave = (t, who) => ({ type: 'leave', t, who });
const offer = (t, to = 'kabir') => ({ type: 'offer', t, to });
const confirm = (t, orderId, riderId, pin) => ({ type: 'confirm', t, orderId, riderId, pin });
const paired = () => [leave(at(21, 53), 'rohan'), offer(at(21, 53)), { type: 'approve', t: at(21, 54), by: 'kabir' }];
const ownBagAt1005 = () => confirm(at(22, 5), 'rohan', 'R1', ROHAN_PIN);
const lastAttempt = (d, orderId) => d.lastAttempt(orderId);

test('on time: own bag at 10:05, second PIN verifies at 10:07, both riders leave after their own handoff', () => {
  const sc = make();
  const events = [
    ...paired(),
    ownBagAt1005(),
    confirm(at(22, 7), 'kabir', 'R2', FIRST_PASS),
    { type: 'walkback', t: at(22, 7), by: 'rohan' },
    { type: 'received', t: at(22, 19), by: 'kabir' },
  ];

  // Before approval Kabir's own reminder is set for 9:55; once approved it's on hold.
  const before = deriveRoommate(sc, events.slice(0, 2), at(21, 53, 30));
  assert.equal(before.owner.plan.state, 'wait');
  assert.equal(before.owner.plan.leaveAt, at(21, 55));
  const held = deriveRoommate(sc, events, at(21, 56));
  assert.equal(held.owner.held, true);
  assert.equal(held.owner.plan, null);
  assert.equal(held.owner.alertActive, false);
  assert.equal(held.pair.pin, FIRST_PASS);

  // Provisional cap before the first rider arrives, fixed at arrival.
  assert.deepEqual(capDeadline(sc, at(22, 0)), { at: at(22, 10), fixed: false });
  assert.deepEqual(capDeadline(sc, at(22, 5)), { at: at(22, 10), fixed: true });

  const d1005 = deriveRoommate(sc, events, at(22, 5));
  assert.equal(d1005.bags.rohan.holder, 'rohan');
  assert.equal(d1005.bags.kabir.holder, null);
  assert.equal(d1005.riders.find((r) => r.id === 'R1').phase, 'left');
  assert.equal(d1005.riders.find((r) => r.id === 'R2').phase, 'to_gate');

  const d1007 = deriveRoommate(sc, events, at(22, 7));
  assert.equal(d1007.bags.kabir.holder, 'rohan');
  assert.equal(d1007.bags.kabir.via, 'pass');
  assert.equal(d1007.pair.stage, 'redeemed');
  assert.equal(d1007.riders.find((r) => r.id === 'R2').phase, 'left');
  assert.equal(d1007.done, false, 'not done until Kabir confirms receipt');

  const end = deriveRoommate(sc, events, at(22, 19));
  assert.equal(end.done, true);
  assert.equal(end.result.paired, true);
  assert.equal(end.result.gateTrips, 1);
  assert.equal(end.result.collectorExtraMin, 2, "two minutes added to the collector's stop");
  assert.deepEqual(end.result.riderWaits, [
    { number: 1, min: 0 },
    { number: 2, min: 0 },
  ]);
});

test('delayed: at 10:06 the second ETA moves to 10:20, so the pair is undone and Kabir is reminded at 10:08', () => {
  const sc = make({ run: 'delayed' });
  const events = [...paired(), ownBagAt1005()];

  const d = deriveRoommate(sc, events, at(22, 6));
  assert.equal(d.pair.stage, 'ended');
  assert.deepEqual(d.pair.end, { reason: 'late', at: at(22, 6) });
  assert.equal(d.owner.held, false);
  assert.equal(d.owner.plan.state, 'wait');
  assert.equal(d.owner.plan.leaveAt, at(22, 8));

  const prompt = deriveRoommate(sc, events, at(22, 8));
  assert.equal(prompt.owner.alertActive, true);
  assert.equal(prompt.owner.promptAt, at(22, 8));

  // The old pass is dead; Rohan can head back with their own bag.
  const more = [
    ...events,
    { type: 'walkback', t: at(22, 6, 10), by: 'rohan' },
    leave(at(22, 8), 'kabir'),
    confirm(at(22, 20), 'kabir', 'R2', FIRST_PASS),
  ];
  const stale = deriveRoommate(sc, more, at(22, 20));
  assert.equal(stale.collector.walkbackAt, at(22, 6, 10));
  assert.equal(lastAttempt(stale, 'kabir').reason, 'revoked');
  assert.equal(stale.bags.kabir.holder, null);

  const own = deriveRoommate(sc, [...more, confirm(at(22, 20, 5), 'kabir', 'R2', KABIR_PIN)], at(22, 20, 5));
  assert.equal(own.bags.kabir.holder, 'kabir');
  assert.equal(own.done, true);
  assert.equal(own.result.paired, false);
  assert.equal(own.result.gateTrips, 2);
  assert.equal(own.result.outcome, 'late');
});

test('delayed: if the delay is only learned after 10:08, Kabir is prompted at once', () => {
  const sc = make({ run: 'delayed' });
  sc.orders.kabir.etas[1].at = at(22, 9);
  const d = deriveRoommate(sc, [...paired(), ownBagAt1005()], at(22, 9));
  assert.equal(d.pair.end.reason, 'late');
  assert.equal(d.owner.alertActive, true);
  assert.equal(d.owner.promptAt, at(22, 9));
});

test('cap: a confirmation at exactly 10:10 succeeds once', () => {
  const sc = make();
  sc.orders.kabir.etas = [{ at: sc.startAt, eta: at(22, 10) }];
  sc.orders.kabir.arriveAt = at(22, 10);
  assert.equal(eligibility(sc, null, at(21, 53)).find((c) => c.personId === 'kabir').ok, true, '10:10 is inside the window');

  const events = [...paired(), ownBagAt1005(), confirm(at(22, 10), 'kabir', 'R2', FIRST_PASS), confirm(at(22, 10), 'kabir', 'R2', FIRST_PASS)];
  const d = deriveRoommate(sc, events, at(22, 10));
  assert.equal(d.bags.kabir.holder, 'rohan');
  assert.deepEqual(
    d.attempts.filter((a) => a.orderId === 'kabir').map((a) => [a.ok, a.reason]),
    [
      [true, 'pass'],
      [false, 'already'],
    ],
  );
  // Still redeemed a minute later.
  assert.equal(deriveRoommate(sc, events, at(22, 11)).pair.stage, 'redeemed');
});

test('cap: with no confirmation by 10:10 the pass expires, even with no ETA, and a 10:11 scan fails', () => {
  const sc = make();
  sc.orders.kabir.etas = [
    { at: sc.startAt, eta: at(22, 10) },
    { at: at(22, 8), eta: null }, // the ETA drops out
  ];
  sc.orders.kabir.arriveAt = at(22, 11);
  const events = [...paired(), ownBagAt1005()];

  assert.equal(deriveRoommate(sc, events, at(22, 10)).pair.stage, 'approved');
  const expired = deriveRoommate(sc, events, at(22, 10, 1));
  assert.deepEqual(expired.pair.end, { reason: 'expired', at: at(22, 10) });
  assert.equal(expired.owner.plan.state, 'no_eta', 'no timed prompt until a fresh ETA arrives');

  const scan = deriveRoommate(sc, [...events, confirm(at(22, 11), 'kabir', 'R2', FIRST_PASS)], at(22, 11));
  assert.equal(lastAttempt(scan, 'kabir').reason, 'expired');
  assert.equal(scan.bags.kabir.holder, null);
  // The rider reaching the gate is the fresh ETA, so Kabir is prompted at once.
  assert.equal(scan.owner.alertActive, true);
  assert.equal(scan.owner.promptAt, at(22, 11));
});

test('same rider: one card for both bags; confirming one leaves the other pending', () => {
  const sc = make({ run: 'same' });
  const events = [...paired(), confirm(at(22, 5, 20), 'rohan', 'R1', ROHAN_PIN)];
  const d = deriveRoommate(sc, events, at(22, 5, 30));
  assert.equal(d.riders.length, 1);
  assert.deepEqual(d.riders[0].orderIds, ['rohan', 'kabir']);
  assert.equal(d.riders[0].phase, 'at_gate');
  assert.equal(d.bags.rohan.holder, 'rohan');
  assert.equal(d.bags.kabir.holder, null);

  // Rohan's own PIN can't release Kabir's bag.
  const wrong = deriveRoommate(sc, [...events, confirm(at(22, 5, 30), 'kabir', 'R1', ROHAN_PIN)], at(22, 5, 30));
  assert.equal(lastAttempt(wrong, 'kabir').reason, 'wrong_pin');
  assert.equal(wrong.bags.kabir.holder, null);

  const both = [...events, confirm(at(22, 5, 40), 'kabir', 'R1', FIRST_PASS)];
  const ok = deriveRoommate(sc, both, at(22, 5, 40));
  assert.equal(ok.bags.kabir.holder, 'rohan');
  assert.equal(ok.riders[0].phase, 'left');

  // A late ETA update or a repeated scan can't undo a verified bag.
  sc.orders.kabir.etas.push({ at: at(22, 6), eta: at(22, 20) });
  const later = deriveRoommate(sc, [...both, confirm(at(22, 7), 'kabir', 'R1', FIRST_PASS)], at(22, 7));
  assert.equal(later.pair.stage, 'redeemed');
  assert.equal(later.bags.kabir.holder, 'rohan');
  assert.equal(lastAttempt(later, 'kabir').reason, 'already');
});

test('a wrong rider, a wrong PIN or a collector who is not at the gate leaves the bag pending', () => {
  const sc = make();
  const events = [...paired(), ownBagAt1005()];
  const tries = [
    confirm(at(22, 7), 'kabir', 'R1', FIRST_PASS), // not Kabir's rider
    confirm(at(22, 7), 'kabir', 'R2', '0000'),
    confirm(at(22, 6), 'kabir', 'R2', FIRST_PASS), // rider not there yet
  ];
  const d = deriveRoommate(sc, [...events, ...tries], at(22, 7));
  assert.deepEqual(
    d.attempts.filter((a) => a.orderId === 'kabir').map((a) => a.reason),
    ['rider_not_here', 'wrong_rider', 'wrong_pin'],
  );
  assert.equal(d.bags.kabir.holder, null);

  // Rohan never left the hostel: the pass can't be used.
  const absent = deriveRoommate(sc, [offer(at(21, 53)), { type: 'approve', t: at(21, 54), by: 'kabir' }, confirm(at(22, 7), 'kabir', 'R2', FIRST_PASS)], at(22, 7));
  assert.equal(lastAttempt(absent, 'kabir').reason, 'not_here');
});

test('Kabir declines: individual pickup stays, with the usual reminder', () => {
  const sc = make();
  const events = [leave(at(21, 53), 'rohan'), offer(at(21, 53)), { type: 'decline', t: at(21, 54), by: 'kabir' }];
  const d = deriveRoommate(sc, events, at(21, 55));
  assert.equal(d.pair.end.reason, 'declined');
  assert.equal(d.pair.pin, null, 'no pass was ever issued');
  assert.equal(d.owner.alertActive, true);
  assert.equal(d.owner.promptAt, at(21, 55));
});

test('withdrawn or cancelled before pickup: the old PIN cannot be redeemed; a new match needs new consent', () => {
  const sc = make();
  for (const end of [{ type: 'withdraw', by: 'kabir' }, { type: 'cancel', by: 'rohan' }]) {
    const events = [...paired(), { ...end, t: at(21, 58) }];
    const d = deriveRoommate(sc, events, at(21, 58));
    assert.equal(d.pair.end.reason, end.type === 'withdraw' ? 'withdrawn' : 'cancelled');
    // The reminder comes straight back: Kabir's 9:55 leave time has passed.
    assert.equal(d.owner.alertActive, true);
    assert.equal(d.owner.promptAt, at(21, 58));
    const scan = deriveRoommate(sc, [...events, ownBagAt1005(), confirm(at(22, 7), 'kabir', 'R2', FIRST_PASS)], at(22, 7));
    assert.equal(lastAttempt(scan, 'kabir').reason, 'revoked');
    assert.equal(scan.bags.kabir.holder, null);
  }

  // A second offer starts unapproved and gets a different PIN.
  const again = [...paired(), { type: 'withdraw', t: at(21, 56), by: 'kabir' }, offer(at(21, 57))];
  const pending = deriveRoommate(sc, again, at(21, 57));
  assert.equal(pending.pair.id, 2);
  assert.equal(pending.pair.stage, 'offered');
  assert.equal(pending.owner.held, false);
  const approved = [...again, { type: 'approve', t: at(21, 57, 30), by: 'kabir' }, ownBagAt1005()];
  const d = deriveRoommate(sc, approved, at(21, 58));
  assert.equal(d.pair.pin, SECOND_PASS);
  const oldPin = deriveRoommate(sc, [...approved, confirm(at(22, 7), 'kabir', 'R2', FIRST_PASS)], at(22, 7));
  assert.equal(lastAttempt(oldPin, 'kabir').reason, 'revoked');
  const newPin = deriveRoommate(sc, [...approved, confirm(at(22, 7), 'kabir', 'R2', SECOND_PASS)], at(22, 7));
  assert.equal(newPin.bags.kabir.holder, 'rohan');
});

test('cash on delivery on either order: no shared pickup is offered', () => {
  const kabirCash = make({ payment: 'kabir-cod' });
  assert.equal(eligibility(kabirCash, null, at(21, 53)).find((c) => c.personId === 'kabir').reason, 'cash');
  const d = deriveRoommate(kabirCash, [leave(at(21, 53), 'rohan'), offer(at(21, 53))], at(21, 54));
  assert.equal(d.pair, null);
  assert.equal(d.rejected[0].reason, 'cash');
  assert.equal(d.owner.plan.state, 'wait', 'Kabir keeps the individual pickup');

  const rohanCash = make({ payment: 'rohan-cod' });
  assert.equal(eligibility(rohanCash, null, at(21, 53)).find((c) => c.personId === 'kabir').reason, 'collector_cash');
});

test('roommate only by default; wing matching adds only verified members of the same wing', () => {
  const okIds = (sc) =>
    eligibility(sc, null, at(21, 53))
      .filter((c) => c.ok)
      .map((c) => c.personId);
  const reason = (sc, id) => eligibility(sc, null, at(21, 53)).find((c) => c.personId === id).reason;

  const roommateOnly = make();
  assert.equal(roommateOnly.wing, false);
  assert.deepEqual(okIds(roommateOnly), ['kabir']);
  assert.equal(reason(roommateOnly, 'dev'), 'not_roommate');

  const wing = make({ wing: true });
  assert.deepEqual(okIds(wing), ['kabir', 'dev']);
  assert.equal(reason(wing, 'arjun'), 'other_wing');
  assert.equal(reason(wing, 'sam'), 'unverified');
  const d = deriveRoommate(wing, [leave(at(21, 53), 'rohan'), offer(at(21, 53), 'arjun')], at(21, 54));
  assert.equal(d.pair, null);
});

test('only one extra bag and one active pass at a time; the window is checked again at approval', () => {
  const sc = make({ wing: true });
  const events = [leave(at(21, 53), 'rohan'), offer(at(21, 53)), offer(at(21, 53), 'dev')];
  const d = deriveRoommate(sc, events, at(21, 54));
  assert.equal(d.pairs.length, 1);
  assert.equal(d.rejected[0].reason, 'collector_busy');
  assert.ok(d.candidates.every((c) => !c.ok));

  // Kabir's ETA moves outside the window before approving.
  const late = make();
  late.orders.kabir.etas.push({ at: at(21, 53, 30), eta: at(22, 30) });
  late.orders.kabir.arriveAt = at(22, 30);
  const lapsed = deriveRoommate(late, [...paired()], at(21, 54));
  assert.equal(lapsed.pair.stage, 'ended');
  assert.equal(lapsed.pair.pin, null);
});

test('events are processed by their timestamps, whatever order they were saved in', () => {
  const sc = make();
  const events = [
    ...paired(),
    ownBagAt1005(),
    confirm(at(22, 7), 'kabir', 'R2', FIRST_PASS),
    { type: 'walkback', t: at(22, 7, 5), by: 'rohan' },
    { type: 'received', t: at(22, 19, 5), by: 'kabir' },
  ];
  const shuffled = [events[5], events[2], events[4], events[0], events[6], events[1], events[3]];
  const a = deriveRoommate(sc, events, at(22, 20)).result;
  const b = deriveRoommate(sc, shuffled, at(22, 20)).result;
  assert.deepEqual(b, a);
});

test('a saved session restores the same outcome, so a refresh cannot revive a pass', () => {
  const sc = make();
  sc.orders.kabir.etas = [{ at: sc.startAt, eta: at(22, 10) }, { at: at(22, 8), eta: null }];
  sc.orders.kabir.arriveAt = at(22, 11);
  const events = [...paired(), ownBagAt1005()];
  const saved = packSession({ run: 'ontime', payment: 'prepaid', wing: false, pick: 'kabir', events, now: at(22, 10, 30) });
  const back = unpackSession(saved);
  assert.deepEqual(back.events, events);
  const d = deriveRoommate(sc, [...back.events, confirm(at(22, 11), 'kabir', 'R2', FIRST_PASS)], at(22, 11));
  assert.equal(d.pair.end.reason, 'expired');
  assert.equal(d.bags.kabir.holder, null);

  // The clock never restores to before a recorded event; junk is dropped.
  const odd = unpackSession(
    JSON.stringify({ v: 1, run: 'nope', payment: 'x', wing: 'yes', events: [...events, { type: 'hack', t: 1 }, { type: 'confirm', t: at(22, 12), pin: '<b>' }], now: at(22, 0) }),
  );
  assert.equal(odd.run, 'ontime');
  assert.equal(odd.payment, 'prepaid');
  assert.equal(odd.wing, false);
  assert.equal(odd.events.length, events.length);
  assert.equal(odd.now, at(22, 5));
  assert.equal(unpackSession('not json'), null);
});

// Plays a run's autopilot the way the page does, resolving PINs as it goes.
function playStory(sc) {
  const events = [];
  for (const step of storyPlan(sc)) {
    for (const e of step.events ?? []) {
      const d = deriveRoommate(sc, events, step.at);
      events.push({ ...e, t: step.at, ...(e.pin ? { pin: resolvePin(sc, d, e.orderId, e.pin) } : {}) });
    }
  }
  return events;
}

test('the three demo runs finish as described', () => {
  const ontime = make();
  const a = deriveRoommate(ontime, playStory(ontime), at(22, 30));
  assert.equal(a.result.paired, true);
  assert.equal(a.result.collectorExtraMin, 2);
  assert.equal(a.rejected.length, 0);

  const delayed = make({ run: 'delayed' });
  const b = deriveRoommate(delayed, playStory(delayed), at(22, 30));
  assert.equal(b.result.paired, false);
  assert.equal(b.result.outcome, 'late');
  assert.equal(b.bags.kabir.holder, 'kabir');
  assert.ok(b.result.riderWaits.every((w) => w.min < 1));
  assert.equal(b.rejected.length, 0);

  const same = make({ run: 'same' });
  const c = deriveRoommate(same, playStory(same), at(22, 30));
  assert.equal(c.result.paired, true);
  assert.equal(c.riders.length, 1);
  assert.ok(c.result.collectorExtraMin < 1);
  assert.equal(c.rejected.length, 0);
});
