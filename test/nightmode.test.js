import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_CAMPUS, validateCampus } from '../lib/campus.js';
import { MIN, fmtRange, todayAt } from '../public/js/time.js';
import {
  afterLastEntry,
  arrivalFromEtaText,
  assignBadge,
  badgeLabel,
  classifyWindow,
  etaWindow,
  gateRuleActive,
  lastEntry,
  leavePlan,
} from '../public/js/nightmode.js';
import { normMenu, priceScale } from '../public/js/normalize.js';

const campus = DEFAULT_CAMPUS;
const base = new Date(2026, 11, 3, 12, 0, 0).getTime();
const at = (hhmm, plus = 0) => todayAt(hhmm, plus, base);

test('gate rule runs from the cutoff until the morning', () => {
  assert.equal(gateRuleActive(at('21:59'), campus), false);
  assert.equal(gateRuleActive(at('22:00'), campus), true);
  assert.equal(gateRuleActive(at('23:30'), campus), true);
  assert.equal(gateRuleActive(at('02:00'), campus), true);
  assert.equal(gateRuleActive(at('06:00'), campus), false);
  assert.equal(gateRuleActive(at('14:00'), campus), false);
});

test('gate rule that does not cross midnight', () => {
  const day = { ...campus, cutoff: '13:00', reopen: '14:00' };
  assert.equal(gateRuleActive(at('13:30'), day), true);
  assert.equal(gateRuleActive(at('14:30'), day), false);
});

test('checkout warns from 9:50 PM: 10 minutes for the trip in, the handoff and the trip out', () => {
  assert.equal(lastEntry(campus), '21:50');
  assert.equal(afterLastEntry(at('21:49'), campus), false);
  assert.equal(afterLastEntry(at('21:50'), campus), true);
  assert.equal(lastEntry({ ...campus, warnLeadMin: 15 }), '21:45');
  assert.equal(lastEntry({ ...campus, cutoff: '00:05', reopen: '06:00' }), '23:55');
});

test('gate arrival windows are classified as door, maybe or gate', () => {
  assert.equal(classifyWindow(at('21:40'), at('21:49'), campus), 'door');
  assert.equal(classifyWindow(at('21:46'), at('21:56'), campus), 'maybe', 'the range overlaps 9:50');
  assert.equal(classifyWindow(at('21:50'), at('21:58'), campus), 'gate');
  assert.equal(classifyWindow(at('21:50'), at('21:58'), { ...campus, warnLeadMin: 0 }), 'door');
});

test('leave plan: wait, leave now, or no prompt without an ETA', () => {
  assert.deepEqual(leavePlan(at('22:05'), 12, at('21:41')), { state: 'wait', leaveAt: at('21:53'), earliestAtGate: at('21:53') });
  assert.equal(leavePlan(at('21:48'), 12, at('21:41')).state, 'leave_now');
  assert.equal(leavePlan(null, 12, at('21:41')).state, 'no_eta');
});

test('badges at the same gate never match, and a retired badge can be reused', () => {
  const first = assignBadge([], 0);
  assert.equal(badgeLabel(first), 'Blue triangle · 27');
  const inUse = [first];
  for (let i = 0; i < 20; i++) inUse.push(assignBadge(inUse, 0));
  assert.equal(new Set(inUse.map(badgeLabel)).size, inUse.length);
  assert.equal(new Set(inUse.slice(0, 16).map((b) => `${b.color} ${b.shape}`)).size, 16);
  assert.deepEqual(assignBadge([], 0), first);
});

test('delivery windows come from Swiggy range text or minutes', () => {
  assert.deepEqual(etaWindow('15-30 mins'), { min: 15, max: 30 });
  assert.deepEqual(etaWindow(undefined, 25), { min: 20, max: 30 });
  assert.deepEqual(etaWindow('25 mins'), { min: 20, max: 30 });
  assert.equal(etaWindow(null), null);
});

test('arrival time is read from ETA text', () => {
  const now = at('21:40');
  assert.equal(arrivalFromEtaText('Arriving in 12 mins', now), now + 12 * MIN);
  assert.equal(arrivalFromEtaText('10-15 mins', now), now + 12.5 * MIN);
  assert.equal(arrivalFromEtaText('Arriving by 10:05 PM', now), at('22:05'));
  assert.equal(arrivalFromEtaText('By 12:10 AM', at('23:50')), at('00:10') + 24 * 60 * MIN);
  assert.equal(arrivalFromEtaText('On the way', now), null);
  assert.equal(arrivalFromEtaText(null, now), null);
});

test('menu prices in paise are detected using cost for two', () => {
  assert.equal(priceScale([24900, 19900, 21900], '₹350 for two'), 0.01);
  assert.equal(priceScale([249, 199, 219], '₹350 for two'), 1);
  assert.equal(priceScale([24900, 19900], null), 0.01);
});

test('nested menu categories are flattened', () => {
  const menu = normMenu({
    categories: [
      { title: 'Mains', subcategories: [{ title: 'Biryani', items: [{ id: '1', name: 'Veg Biryani', price: 199, isVeg: true }] }] },
      { title: 'Drinks', items: [{ id: '2', name: 'Lassi', price: 79, inStock: 0 }] },
    ],
  });
  assert.deepEqual(
    menu.sections.map((s) => s.title),
    ['Mains · Biryani', 'Drinks'],
  );
  assert.equal(menu.sections[1].items[0].inStock, false);
});

test('campus settings are validated', () => {
  assert.deepEqual(validateCampus(structuredClone(DEFAULT_CAMPUS)), DEFAULT_CAMPUS);
  assert.throws(() => validateCampus({ ...DEFAULT_CAMPUS, cutoff: '10pm' }), /22:00/);
  assert.throws(
    () => validateCampus({ ...DEFAULT_CAMPUS, hostels: [{ id: 'A', name: 'A', walkMin: 5 }, { id: 'A', name: 'B', walkMin: 5 }] }),
    /same id/,
  );
  assert.throws(() => validateCampus({ ...DEFAULT_CAMPUS, hostels: [] }), /between 1 and 8/);
  assert.throws(() => validateCampus({ ...DEFAULT_CAMPUS, warnLeadMin: 'ten' }), /whole number/);
  assert.throws(() => validateCampus({ ...DEFAULT_CAMPUS, cutoff: '06:30', reopen: '06:00', warnLeadMin: 30 }), /shorter/);
  const older = structuredClone(DEFAULT_CAMPUS);
  delete older.warnLeadMin;
  delete older.lastEntryConfirmed;
  assert.equal(validateCampus(older).warnLeadMin, 10, 'settings saved before the warning lead existed still load');
});

test('fmtRange drops the repeated AM/PM', () => {
  const clock = (h, m) => new Date(2026, 11, 3, h, m).getTime();
  assert.equal(fmtRange(clock(21, 53), clock(22, 8)), '9:53–10:08 PM');
  assert.equal(fmtRange(clock(23, 50), clock(24, 5)), '11:50 PM–12:05 AM');
});
