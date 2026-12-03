// The Night Mode rules, with no screen code, so they can be tested on their own.

import { MIN, fmtHHMM } from './time.js';

export function parseHHMM(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

function minuteOfDay(ts) {
  const d = new Date(ts);
  return d.getHours() * 60 + d.getMinutes() + d.getSeconds() / 60;
}

/** True when riders must stop at the gate at time `ts` (handles rules that run past midnight). */
export function gateRuleActive(ts, campus) {
  const m = minuteOfDay(ts);
  const cutoff = parseHHMM(campus.cutoff);
  const reopen = parseHHMM(campus.reopen);
  return cutoff > reopen ? m >= cutoff || m < reopen : m >= cutoff && m < reopen;
}

function hhmmFromMinutes(m) {
  const day = ((m % 1440) + 1440) % 1440;
  return `${String(Math.floor(day / 60)).padStart(2, '0')}:${String(day % 60).padStart(2, '0')}`;
}

/** "21:50": the last time a rider reaching the gate can still go in, hand over and get back out. */
export function lastEntry(campus) {
  return hhmmFromMinutes(parseHHMM(campus.cutoff) - (campus.warnLeadMin ?? 0));
}

/**
 * True when a rider reaching the gate at `ts` should hand over at the gate:
 * from the last entry time (the cutoff minus the warning lead) until the morning.
 */
export function afterLastEntry(ts, campus) {
  return gateRuleActive(ts, { ...campus, cutoff: lastEntry(campus) });
}

/**
 * Where an order whose rider reaches the gate somewhere in [start, end] will be
 * handed over: 'door' (rider can go in), 'gate' (rider hands over at the gate) or 'maybe'.
 */
export function classifyWindow(start, end, campus) {
  const first = afterLastEntry(start, campus);
  const last = afterLastEntry(end, campus);
  if (first && last) return 'gate';
  if (!first && !last) return 'door';
  return 'maybe';
}

/** The rule in one sentence, for checkout and the home banner. */
export function ruleSentence(campus, hostelName) {
  const cutoff = fmtHHMM(campus.cutoff);
  const last = fmtHHMM(lastEntry(campus));
  const gate = campus.gateName;
  if (campus.lastEntryConfirmed) return `Campus security has confirmed that riders can't come in after ${last}, so later orders are handed over at ${gate}.`;
  if (!campus.warnLeadMin) return `Riders can't come in after ${cutoff}, so later orders are handed over at ${gate}.`;
  return `Riders must be back outside campus by ${cutoff}. A rider reaching ${gate} after ${last} may not have time to reach ${hostelName ?? 'your hostel'} and return, so they hand over at the gate.`;
}

/** Delivery window in minutes from a Swiggy restaurant ("25-30 mins", or a single number). */
export function etaWindow(rangeText, minutes) {
  const range = /(\d+)\s*[-–]\s*(\d+)/.exec(rangeText ?? '');
  if (range) {
    const a = Number(range[1]);
    const b = Number(range[2]);
    return { min: Math.min(a, b), max: Math.max(a, b) };
  }
  const single = /(\d+)/.exec(rangeText ?? '');
  const n = Number.isFinite(minutes) ? minutes : single ? Number(single[1]) : NaN;
  if (!Number.isFinite(n)) return null;
  return { min: Math.max(5, n - 5), max: n + 5 };
}

/**
 * Arrival time from Swiggy's free-text ETA, e.g. "Arriving in 12 mins",
 * "10-15 mins" or "Arriving by 10:05 PM". Returns null when there's no usable ETA.
 */
export function arrivalFromEtaText(text, now) {
  if (!text) return null;
  const range = /(\d+)\s*[-–]\s*(\d+)\s*min/i.exec(text);
  if (range) return now + ((Number(range[1]) + Number(range[2])) / 2) * MIN;
  const mins = /(\d+)\s*min/i.exec(text);
  if (mins) return now + Number(mins[1]) * MIN;
  const clock = /(\d{1,2}):(\d{2})\s*(am|pm)?/i.exec(text);
  if (clock) {
    const suffix = (clock[3] ?? '').toLowerCase();
    let hour = Number(clock[1]);
    if (suffix) hour = (hour % 12) + (suffix === 'pm' ? 12 : 0);
    const d = new Date(now);
    d.setHours(hour, Number(clock[2]), 0, 0);
    let ts = d.getTime();
    if (ts < now - 30 * MIN) ts += 24 * 60 * MIN; // "12:10 AM" seen at 11:50 PM
    return ts;
  }
  return null;
}

/** When the student should start walking so they reach the gate as the rider does. */
export function leaveTime(gateEta, walkMin) {
  return gateEta - walkMin * MIN;
}

/**
 * What the walking reminder should do at `now`:
 *   'no_eta'    no rider ETA: keep the meeting point visible, send no timed prompt
 *   'wait'      the student should leave at `leaveAt`
 *   'leave_now' the leave time has come (or already passed): prompt now
 * `earliestAtGate` is when the student would reach the gate if they left now.
 */
export function leavePlan(gateEta, walkMin, now) {
  if (gateEta == null) return { state: 'no_eta', leaveAt: null, earliestAtGate: now + walkMin * MIN };
  const leaveAt = leaveTime(gateEta, walkMin);
  return { state: now >= leaveAt ? 'leave_now' : 'wait', leaveAt, earliestAtGate: now + walkMin * MIN };
}

// ---- Gate badges -----------------------------------------------------------------------
// A shape, a colour and a number shown on both phones, so a rider and a student
// can find each other when several riders wait at the same booth. The badge
// helps them meet; it doesn't replace Swiggy's usual delivery check.

export const BADGE_COLORS = [
  { name: 'Blue', hex: '#1D4ED8' },
  { name: 'Orange', hex: '#C2410C' },
  { name: 'Green', hex: '#15803D' },
  { name: 'Purple', hex: '#7E22CE' },
];
export const BADGE_SHAPES = ['triangle', 'circle', 'square', 'diamond'];

export function badgeLabel(b) {
  return `${b.color} ${b.shape} · ${b.number}`;
}

export function badgeHex(b) {
  return BADGE_COLORS.find((c) => c.name === b.color)?.hex ?? '#141933';
}

/**
 * A badge whose colour-and-shape and number differ from every badge still in
 * use at the same gate (badges are retired at handoff). The same `inUse` and
 * `seed` always give the same badge; seed 0 with nothing in use gives "Blue triangle · 27".
 */
export function assignBadge(inUse = [], seed = 0) {
  const kinds = BADGE_COLORS.length * BADGE_SHAPES.length;
  const kindOf = (k) => ({ color: BADGE_COLORS[k % BADGE_COLORS.length].name, shape: BADGE_SHAPES[Math.floor(k / BADGE_COLORS.length)] });
  const takenKinds = new Set(inUse.map((b) => `${b.color} ${b.shape}`));
  const takenNumbers = new Set(inUse.map((b) => b.number));
  const start = ((seed % kinds) + kinds) % kinds;
  let k = start;
  for (let i = 0; i < kinds; i++) {
    const c = (start + i) % kinds;
    const { color, shape } = kindOf(c);
    if (!takenKinds.has(`${color} ${shape}`)) {
      k = c;
      break;
    }
  }
  let number = 10 + ((((seed * 37 + 17) % 90) + 90) % 90);
  for (let i = 0; i < 90 && takenNumbers.has(number); i++) number = number === 99 ? 10 : number + 1;
  return { ...kindOf(k), number };
}

/** A whole number from any text, for seeding a badge from an order id. */
export function seedFrom(text) {
  let h = 0;
  for (const ch of String(text)) h = (h * 31 + ch.charCodeAt(0)) % 100_003;
  return h;
}

export function cutoffLabel(campus) {
  return fmtHHMM(campus.cutoff);
}

export function meetingPoint(campus) {
  return `${campus.gateName} · ${campus.landmark}`;
}
