import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  AISHA,
  DEFAULT_QUOTE,
  MEERA,
  checkQuote,
  deriveBatch,
  packSession,
  previewReserve,
  storyIssue,
  studentState,
  unpackSession,
} from '../public/js/batch.js';
import { MIN, fmtTime } from '../public/js/time.js';
import { make, playStory } from './batch-helpers.js';

const SEC = 1000;
const Q = (over = {}) => ({ ...DEFAULT_QUOTE, ...over });

/** A run where only the test's own events happen (the sample students just send requests). */
function session(quoteOver = {}) {
  const sc = make({ quiet: true });
  const events = [];
  let seq = 0;
  const add = (type, t, extra = {}) => {
    const e = { type, t, seq, id: `e-${seq}`, ...extra };
    seq++;
    events.push(e);
    return e;
  };
  add('post', sc.at('12:00'), { quote: Q(quoteOver) });
  const reserve = (t, student, qty = 1, extra = {}) => add('reserve', t, { student, qty, resId: `r-${student}-${seq}`, ...extra });
  return { sc, events, add, reserve, v: (t) => deriveBatch(sc, events, t), p: (i) => sc.pool[i] };
}

const lastAttempt = (v, id) => [...v.attempts].reverse().find((a) => a.student === id);
const logCount = (v, re) => v.log.filter((l) => re.test(l.text)).length;

// ---- The four scripted runs, default quote: litti chokha, ₹89, 20 to 30, by 5 PM, slots from 8 PM ----

test("Meera's story: the batch fills at 4:40, one ticket, Meera collects bag #14 in the 8:15 slot", () => {
  const { end, shown, notes, at, sc } = playStory('fills');
  // Before approving she sees the slot, the walk and the leave time.
  assert.equal(shown.ok, true);
  assert.equal(fmtTime(shown.slotAt), '8:15 PM');
  assert.equal(shown.walkMin, 12);
  assert.equal(fmtTime(shown.leaveAt), '8:03 PM');
  assert.equal(shown.total, 178);
  assert.equal(shown.chargedNow, false);

  const preview = notes.find((n) => n.note === 'preview').view;
  assert.equal(preview.counts.held, 18);
  assert.equal(preview.counts.paid, 0);

  const ticket = notes.find((n) => n.note === 'ticket').view;
  assert.equal(ticket.counts.paid, 20);
  assert.equal(ticket.counts.held, 0);
  assert.equal(fmtTime(ticket.ticket.issuedAt), '4:40 PM');

  const r = end.result;
  assert.equal(r.outcome, 'ran');
  assert.equal(r.portions, 20);
  assert.equal(r.bags, 14);
  assert.equal(r.gross, 1780);
  assert.equal(r.refunded, 0);
  assert.equal(r.net, 1780);
  assert.equal(r.tickets, 1);
  assert.equal(logCount(end, /^Prep ticket issued/), 1);
  // Demand: 22 asked for litti, 12 of them paid, 10 didn't, 2 joined without asking.
  assert.equal(r.requested, 22);
  assert.equal(r.requestersPaid, 12);
  assert.equal(end.counts.notConverted, 10);
  assert.equal(r.direct, 2);

  const meera = studentState(end, MEERA);
  assert.equal(meera.bag.label, 14);
  assert.equal(fmtTime(meera.bag.slotAt), '8:15 PM');
  assert.equal(meera.bag.qty, 2);
  assert.equal(fmtTime(meera.bag.collectedAt), '8:15 PM');

  // At 8:03 her reminder says leave now; at 8:02 it waits.
  assert.equal(studentState(at(sc.at('20:02')), MEERA).alertActive, false);
  assert.equal(studentState(at(sc.at('20:03')), MEERA).alertActive, true);
  assert.equal(fmtTime(studentState(at(sc.at('20:03')), MEERA).plan.leaveAt), '8:03 PM');

  // Aisha has the first bag in the 8:00 slot and leaves at 7:48.
  const aisha = studentState(end, AISHA);
  assert.equal(aisha.bag.label, 1);
  assert.equal(fmtTime(aisha.bag.slotAt), '8:00 PM');
  assert.equal(fmtTime(studentState(at(sc.at('19:48')), AISHA).plan.leaveAt), '7:48 PM');

  // The repeat scan is ignored and keeps the first time.
  const again = end.scans.at(-1);
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'already');
  assert.equal(fmtTime(again.at), '8:15 PM');
});

test('alternate ending: 19 of 20 held at 5 PM, every hold released, nothing charged, no ticket', () => {
  const { end, notes } = playStory('short');
  const held = notes.find((n) => n.note === 'held').view;
  assert.equal(held.counts.held, 19);
  assert.equal(held.counts.paid, 0);
  assert.equal(end.outcome, 'expired');
  assert.equal(end.ticket, null);
  assert.equal(end.money.gross, 0);
  assert.equal(end.money.refunded, 0);
  assert.equal(end.counts.held, 0);
  assert.ok(end.res.every((r) => r.status === 'released'));
  assert.equal(studentState(end, MEERA).res[0].status, 'released');
  assert.match(end.log.at(-1).text, /expired at 19\/20/);
  assert.equal(end.done, true);
});

test('payment check 1: one capture fails, a late buyer fills the gap, the replayed payment is ignored', () => {
  const { end, notes } = playStory('failfill');
  const failed = notes.find((n) => n.note === 'failed').view;
  assert.equal(failed.counts.paid, 19);
  assert.equal(failed.ticket, null);
  // Meera is charged but below the minimum: the phone says so, with the refund promise.
  const m = studentState(failed, MEERA);
  assert.equal(m.paidQty, 2);
  assert.equal(failed.offer.min - failed.counts.paid, 1);

  const filled = notes.find((n) => n.note === 'filled').view;
  assert.equal(filled.counts.paid, 20);
  assert.ok(filled.ticket);

  assert.equal(end.result.tickets, 1);
  assert.equal(logCount(end, /^Prep ticket issued/), 1);
  assert.equal(end.money.gross, 1780);
  const replay = end.log.find((l) => l.reason === 'duplicate_payment');
  assert.ok(replay, 'the replay is in the log');
  assert.equal(end.payments.filter((p) => p.ref === 'pay-r-manav').length, 1);
  assert.equal(end.payments.filter((p) => !p.ok).length, 1);
  assert.equal(studentState(end, MEERA).bag.label, 13);
});

test('payment check 2: the gap stays open, the batch expires at 19/20 and every paid portion is refunded', () => {
  const { end } = playStory('failstay');
  assert.equal(end.outcome, 'expired');
  assert.equal(end.money.gross, 1691);
  assert.equal(end.money.refunded, 1691);
  assert.equal(end.money.net, 0);
  assert.equal(end.result.tickets, 0);
  assert.equal(studentState(end, MEERA).res[0].status, 'refunded');
  assert.ok(end.res.filter((r) => r.status !== 'failed').every((r) => r.status === 'refunded'));
});

test('the scripted runs follow the posted quote: 16 portions at ₹95', () => {
  const quote = Q({ min: 16, price: 95 });
  assert.equal(storyIssue(quote), null);
  const fills = playStory('fills', quote).end;
  assert.equal(fills.result.portions, 16);
  assert.equal(fills.money.gross, 1520);
  const stays = playStory('failstay', quote).end;
  assert.equal(stays.money.refunded, 1425);
  assert.equal(stays.money.net, 0);
  const short = playStory('short', quote).end;
  assert.match(short.log.at(-1).text, /expired at 15\/16/);
});

// ---- The rules ----------------------------------------------------------------------------

test('a reservation at 4:59:59 PM is accepted; one at 5:00:00 PM is refused', () => {
  const s = session();
  const deadline = s.sc.at('17:00');
  s.reserve(deadline - SEC, s.p(0));
  s.reserve(deadline, s.p(1));
  const v = s.v(deadline + MIN);
  assert.equal(lastAttempt(v, s.p(0)).ok, true);
  assert.equal(lastAttempt(v, s.p(1)).ok, false);
  assert.equal(lastAttempt(v, s.p(1)).reason, 'closed');
  assert.equal(previewReserve(v, s.p(2), 1).reason, 'closed');
});

test('at most 4 portions per student across repeat reservations, all in one bag and one slot', () => {
  const s = session({ min: 4 });
  const t = s.sc.at('12:10');
  s.reserve(t, MEERA, 2);
  for (let i = 0; i < 7; i++) s.reserve(t + (i + 1) * SEC, s.p(i)); // the 8:00 slot is now full
  assert.equal(s.v(t + MIN).slotUse[0], 8);
  assert.equal(previewReserve(s.v(t + MIN), MEERA, 2).keepsSlot, true);
  s.reserve(t + 2 * MIN, MEERA, 2);
  s.reserve(t + 3 * MIN, MEERA, 1);
  const v = s.v(t + 4 * MIN);
  const last = lastAttempt(v, MEERA);
  assert.equal(last.reason, 'limit');
  assert.equal(last.allowed, 0);
  assert.equal(studentState(v, MEERA).qty, 4);
  assert.deepEqual(studentState(v, MEERA).activeRes.map((r) => r.slot), [0, 0]);
  const closed = s.v(s.sc.at('17:01'));
  const bag = studentState(closed, MEERA).bag;
  assert.equal(bag.qty, 4);
  assert.equal(bag.slot, 0);
  assert.equal(closed.bags.filter((b) => b.student === MEERA).length, 1);
});

test('asking for 2 when 1 is left is refused in full, never cut down', () => {
  const s = session({ min: 5, max: 5 });
  const t = s.sc.at('12:10');
  s.reserve(t, s.p(0), 4);
  s.reserve(t + MIN, s.p(1), 2);
  let v = s.v(t + 2 * MIN);
  const refused = lastAttempt(v, s.p(1));
  assert.equal(refused.reason, 'only_left');
  assert.equal(refused.left, 1);
  assert.equal(studentState(v, s.p(1)).qty, 0);
  assert.equal(v.counts.active, 4);
  s.reserve(t + 3 * MIN, s.p(1), 1);
  v = s.v(t + 4 * MIN);
  assert.equal(studentState(v, s.p(1)).qty, 1);
  assert.equal(v.counts.left, 0);
});

test('two students racing for the last portion: the lower sequence number wins, whatever order the log is in', () => {
  const s = session();
  const t = s.sc.at('13:00');
  for (let i = 0; i < 7; i++) s.reserve(t + i * SEC, s.p(i), 4);
  s.reserve(t + 10 * SEC, s.p(7), 1); // 29 of 30
  const race = s.sc.at('14:00');
  s.reserve(race, s.p(8), 1);
  s.reserve(race, s.p(9), 1);
  const v = s.v(race + MIN);
  assert.equal(lastAttempt(v, s.p(8)).ok, true);
  assert.equal(lastAttempt(v, s.p(9)).reason, 'sold_out');
  assert.equal(v.counts.left, 0);
  const shuffled = [...s.events].reverse();
  const w = deriveBatch(s.sc, shuffled, race + MIN);
  assert.deepEqual(w.res, v.res);
  assert.deepEqual(w.log, v.log);
});

test('30 one-portion buyers fill the four slots 8 + 8 + 8 + 6; the 31st is told it is sold out', () => {
  const s = session();
  const t = s.sc.at('12:10');
  for (let i = 0; i < 31; i++) s.reserve(t + i * MIN, s.p(i));
  const v = s.v(s.sc.at('17:00') - SEC);
  assert.deepEqual(v.slotUse, [8, 8, 8, 6]);
  assert.equal(lastAttempt(v, s.p(30)).reason, 'sold_out');
  const closed = s.v(s.sc.at('17:00'));
  assert.equal(closed.bags.length, 30);
  assert.deepEqual(closed.bags.map((b) => b.label), Array.from({ length: 30 }, (_, i) => i + 1));
  // Bags are labelled in slot order, and each has its own PIN and badge.
  assert.ok(closed.bags.every((b, i, all) => i === 0 || all[i - 1].slot <= b.slot));
  assert.equal(new Set(closed.bags.map((b) => b.pin)).size >= 28, true);
  assert.equal(new Set(closed.bags.map((b) => `${b.badge.color}|${b.badge.shape}|${b.badge.number}`)).size, 30);
});

test('a slot shown before approval that fills in the meantime is refused, with the next free slot', () => {
  const s = session();
  const t = s.sc.at('12:10');
  for (let i = 0; i < 7; i++) s.reserve(t + i * SEC, s.p(i));
  const shown = previewReserve(s.v(t + MIN), s.p(10), 1);
  assert.equal(shown.slot, 0);
  s.reserve(t + 2 * MIN, s.p(7)); // takes the last place in the 8:00 slot
  s.reserve(t + 3 * MIN, s.p(10), 1, { slot: shown.slot });
  const v = s.v(t + 4 * MIN);
  const refused = lastAttempt(v, s.p(10));
  assert.equal(refused.reason, 'slot_full');
  assert.equal(refused.next, 1);
  assert.equal(studentState(v, s.p(10)).qty, 0);
  assert.equal(previewReserve(v, s.p(10), 1).slot, 1);
});

test("a cancellation frees a place without moving anyone else's slot", () => {
  const s = session();
  const t = s.sc.at('12:10');
  for (let i = 0; i < 9; i++) s.reserve(t + i * SEC, s.p(i));
  const before = s.v(t + MIN);
  assert.equal(studentState(before, s.p(8)).slot, 1);
  const first = before.res.find((r) => r.student === s.p(0));
  s.add('cancel', t + 2 * MIN, { resId: first.id, student: s.p(0) });
  s.reserve(t + 3 * MIN, s.p(9));
  const v = s.v(t + 4 * MIN);
  assert.equal(studentState(v, s.p(0)).qty, 0);
  assert.equal(studentState(v, s.p(8)).slot, 1);
  assert.equal(studentState(v, s.p(9)).slot, 0);
  assert.deepEqual(v.slotUse, [8, 1, 0, 0]);
});

test('cancelling before payment is taken releases the hold; after capture starts it is refused', () => {
  const s = session({ min: 3 });
  const t = s.sc.at('12:10');
  s.reserve(t, s.p(0), 2);
  const r0 = s.v(t).res[0];
  s.add('cancel', t + MIN, { resId: r0.id, student: s.p(0) });
  s.reserve(t + 2 * MIN, s.p(1), 2);
  s.reserve(t + 3 * MIN, s.p(2), 1); // 3 held: payment is taken
  const r1 = s.v(t + 3 * MIN).res.find((r) => r.student === s.p(1));
  s.add('cancel', t + 4 * MIN, { resId: r1.id, student: s.p(1) });
  const v = s.v(t + 5 * MIN);
  assert.equal(v.res.find((r) => r.student === s.p(0)).status, 'cancelled');
  assert.equal(v.res.find((r) => r.student === s.p(1)).status, 'paid');
  assert.equal(lastAttempt(v, s.p(1)).reason, 'capture_started');
  assert.equal(v.money.gross, 3 * 89);
});

test('once payment is being taken, a new reservation is charged at once and the same ticket is updated', () => {
  const s = session({ min: 2 });
  const t = s.sc.at('12:10');
  s.reserve(t, s.p(0), 2);
  s.reserve(t + MIN, s.p(1), 1);
  const v = s.v(t + 2 * MIN);
  assert.equal(v.res[1].status, 'paid');
  assert.equal(v.ticket.qty, 3);
  assert.equal(logCount(v, /^Prep ticket issued/), 1);
  assert.equal(logCount(v, /^Same prep ticket updated/), 1);
  const closed = s.v(s.sc.at('17:00'));
  assert.equal(closed.ticket.frozenAt, s.sc.at('17:00'));
});

test('a capture set to fail frees its portions, and the minimum is counted again', () => {
  const s = session({ min: 3 });
  const t = s.sc.at('12:10');
  s.add('failNext', t - MIN, {});
  s.reserve(t, s.p(0), 1);
  s.reserve(t + MIN, s.p(1), 2); // 3 held: capture; p(0)'s card fails
  let v = s.v(t + 2 * MIN);
  assert.equal(v.res[0].status, 'failed');
  assert.equal(v.counts.paid, 2);
  assert.equal(v.ticket, null);
  assert.equal(v.failArmed, false);
  s.reserve(t + 3 * MIN, s.p(2), 1);
  v = s.v(t + 4 * MIN);
  assert.equal(v.counts.paid, 3);
  assert.ok(v.ticket);
});

function handover() {
  const s = session({ min: 2 });
  s.reserve(s.sc.at('12:10'), MEERA, 2);
  s.reserve(s.sc.at('12:20'), s.p(0), 1);
  return s;
}

test('the PIN works only after the batch reaches the gate and the rider hands it to the attendant', () => {
  const s = handover();
  const closed = s.v(s.sc.at('17:00'));
  const bag = closed.bags.find((b) => b.student === MEERA);
  const scan = (hhmm, pin = bag.pin) => s.add('scan', s.sc.at(hhmm), { bagId: bag.id, pin });
  scan('19:50');
  scan('19:56');
  s.add('transfer', s.sc.at('19:57'));
  const wrong = bag.pin === '1234' ? '4321' : '1234';
  scan('20:00', wrong);
  scan('20:15');
  scan('20:16');
  const v = s.v(s.sc.at('20:17'));
  assert.deepEqual(
    v.scans.map((x) => x.reason ?? 'ok'),
    ['not_arrived', 'with_rider', 'wrong_pin', 'ok', 'already'],
  );
  assert.equal(v.scans.at(-1).at, s.sc.at('20:15'));
  const b = v.bags.find((x) => x.id === bag.id);
  assert.equal(b.collectedAt, s.sc.at('20:15'));
  assert.equal(b.holder, 'student');
  // A wrong PIN leaves the bag with the attendant.
  assert.equal(s.v(s.sc.at('20:01')).bags.find((x) => x.id === bag.id).holder, 'attendant');
});

test('at 9 PM pickup closes: an uncollected bag is marked Not collected and stays with its holder', () => {
  const s = handover();
  s.add('transfer', s.sc.at('19:57'));
  const v = s.v(s.sc.at('21:00'));
  assert.equal(v.endedAt, s.sc.at('21:00'));
  const left = v.bags.filter((b) => b.notCollected);
  assert.equal(left.length, 2);
  assert.ok(left.every((b) => b.holder === 'attendant'));
  assert.equal(v.money.refunded, 0);
  assert.equal(v.done, true);
  s.add('scan', s.sc.at('21:00'), { bagId: left[0].id, pin: left[0].pin }); // same second: the close goes first
  const after = s.v(s.sc.at('21:01'));
  assert.equal(after.scans.at(-1).reason, 'closed');
});

test('the story run at 9 PM: 13 of 14 bags collected, the no-show kept by the attendant', () => {
  const { at, sc } = playStory('fills');
  const v = at(sc.at('21:00'));
  assert.equal(v.result.collected, 13);
  const left = v.bags.filter((b) => b.notCollected);
  assert.equal(left.length, 1);
  assert.equal(left[0].holder, 'attendant');
  // Jumping straight to 9 PM runs each scheduled moment once.
  assert.equal(v.log.filter((l) => l.type === 'close').length, 1);
  assert.equal(v.log.filter((l) => l.type === 'drop').length, 1);
  assert.equal(v.log.filter((l) => l.type === 'end').length, 1);
});

test('a repeated event id changes nothing', () => {
  const s = session();
  const e = s.reserve(s.sc.at('12:10'), s.p(0), 2);
  s.events.push({ ...e });
  const v = s.v(s.sc.at('12:20'));
  assert.equal(v.res.length, 1);
  assert.equal(v.counts.held, 2);
  assert.equal(v.log.filter((l) => l.reason === 'repeat_id').length, 1);
});

test('the board takes free requests until the offer is posted, one per student and dish', () => {
  const sc = make({ quiet: true });
  const events = [
    { id: 'a', seq: 0, t: sc.at('09:30'), type: 'request', student: MEERA, dish: 'litti' },
    { id: 'b', seq: 1, t: sc.at('09:31'), type: 'request', student: MEERA, dish: 'litti' },
    { id: 'c', seq: 2, t: sc.at('12:00'), type: 'post', quote: Q() },
    { id: 'd', seq: 3, t: sc.at('12:05'), type: 'request', student: MEERA, dish: 'chole' },
  ];
  const morning = deriveBatch(sc, events, sc.at('11:30'));
  const counts = Object.fromEntries(morning.board.map((d) => [d.id, d.students.length]));
  assert.deepEqual(counts, { litti: 22, chole: 9, biryani: 6 });
  assert.equal(morning.offer, null);
  const v = deriveBatch(sc, events, sc.at('12:10'));
  assert.equal(v.log.find((l) => l.reason === 'already_requested').outcome, 'ignored');
  assert.equal(v.log.find((l) => l.reason === 'board_closed').outcome, 'refused');
  assert.equal(v.board.find((d) => d.id === 'chole').students.includes(MEERA), false);
});

test('an offer whose deadline has passed is not posted', () => {
  const sc = make({ quiet: true });
  const events = [{ id: 'p', seq: 0, t: sc.at('17:30'), type: 'post', quote: Q() }];
  const v = deriveBatch(sc, events, sc.at('17:31'));
  assert.equal(v.offer, null);
  assert.equal(v.log.at(-1).reason, 'past_deadline');
});

test('the same log always gives the same result, from any order and from a saved session', () => {
  const { events, sc, end } = playStory('fills');
  const shuffled = [...events].sort((a, b) => ((a.seq * 7919) % 13) - ((b.seq * 7919) % 13));
  assert.deepEqual(deriveBatch(sc, shuffled, end.now).result, end.result);
  const text = packSession({ run: 'fills', quote: DEFAULT_QUOTE, events, seq: events.length, now: end.now, day: sc.day });
  const back = unpackSession(text);
  assert.equal(back.run, 'fills');
  assert.deepEqual(back.quote, { ...DEFAULT_QUOTE });
  assert.deepEqual(back.events, events);
  assert.equal(back.seq, events.length);
  assert.deepEqual(deriveBatch(sc, back.events, back.now).result, end.result);
});

test('a saved session drops malformed events and never moves the clock back', () => {
  const sc = make();
  const t = sc.at('12:10');
  const good = { id: 'e-0', seq: 0, t, type: 'reserve', student: MEERA, qty: 2, resId: 'meera-1', slot: 1 };
  const text = JSON.stringify({
    v: 1,
    run: 'nope',
    quote: { ...DEFAULT_QUOTE, price: '95' },
    events: [good, { ...good, id: 'e-1', seq: 1, type: 'hack' }, { ...good, id: 'bad id!', seq: 2 }, { ...good, id: 'e-3', seq: 3, qty: 0 }],
    seq: 1,
    now: t - MIN,
    day: sc.day,
  });
  const s = unpackSession(text);
  assert.equal(s.run, 'fills');
  assert.equal(s.quote.price, 95);
  assert.deepEqual(s.events, [good]);
  assert.equal(s.now, t);
  assert.equal(unpackSession('{'), null);
  assert.equal(unpackSession(JSON.stringify({ v: 2, events: [], now: 1, day: 1 })), null);
});

test('the kitchen form explains what is wrong with a quote', () => {
  assert.deepEqual(checkQuote(Q()), {});
  assert.ok(checkQuote(Q({ min: 31 })).max);
  assert.ok(checkQuote(Q({ max: 40 })).slots, '4 slots hold only 32 bags');
  assert.ok(checkQuote(Q({ deadline: '19:30' })).deadline, 'must close 35 minutes before the first slot');
  assert.deepEqual(checkQuote(Q({ deadline: '19:25' })), {});
  assert.ok(checkQuote(Q({ firstSlot: '23:30', deadline: '17:00' })).firstSlot);
  assert.ok(checkQuote(Q({ price: 89.5 })).price);
  assert.ok(checkQuote(Q({ perBuyer: 0 })).perBuyer);
  assert.ok(checkQuote(Q({ deadline: '9:00' })).deadline);
  assert.ok(checkQuote(Q({ dish: 'pizza' })).dish);
  assert.equal(storyIssue(Q({ perBuyer: 1 })), 'The scripted runs need at least 2 portions per student (Meera reserves 2).');
  assert.match(storyIssue(Q({ deadline: '12:30' })), /1 PM/);
});
