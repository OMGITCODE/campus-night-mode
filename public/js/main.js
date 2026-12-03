// Runs the demo page: state, the clock, user actions and the "Play the story" autopilot.

import { SimClock, RealClock } from './clock.js';
import { MIN, fmtTime, fmtMinutes, fmtHHMM, todayAt } from './time.js';
import { afterLastEntry, arrivalFromEtaText, assignBadge, badgeLabel, lastEntry, leavePlan, meetingPoint, seedFrom } from './nightmode.js';
import { newSampleOrder, deriveSample, KITCHEN, SAMPLE_GATE_BADGES } from './sim.js';
import { sampleSearch, sampleMenu, STORY } from './data-sample.js';
import { normRestaurants, normMenu, normOrders, normDeliveryStatus } from './normalize.js';
import { liveApi, campusApi } from './data-live.js';
import { renderStudent, checkoutWarning, arrivalWindow } from './student.js';
import { renderRider } from './rider.js';
import { renderPanel } from './panel.js';
import { esc } from './ui.js';
import { buildScenario, deriveRoommate, storyPlan, resolvePin, packSession, unpackSession, etaAt, SESSION_KEY, RUNS, PAYMENTS, CAP_MIN } from './roommate.js';
import { renderCollector, renderOwner, renderRiders, pinTarget, pickedCandidate } from './roommate-view.js';
import {
  buildBatch,
  deriveBatch,
  storyPlan as batchStoryPlan,
  previewReserve,
  packSession as packBatchSession,
  unpackSession as unpackBatchSession,
  checkQuote,
  storyIssue,
  studentState,
  DEFAULT_QUOTE,
  DISHES,
  DROP_BEFORE_MIN,
  RUNS as BATCH_RUNS,
  SESSION_KEY as BATCH_KEY,
  MEERA,
  AISHA,
  ATTENDANT,
} from './batch.js';
import { renderBatchStudent, renderKitchen, renderGate, padBag } from './batch-view.js';

const els = {
  panel: document.querySelector('#panel'),
  student: document.querySelector('#student-screen'),
  rider: document.querySelector('#rider-screen'),
  times: document.querySelectorAll('.phone-time'),
  studentLabel: document.querySelector('#student-label'),
  modeButtons: document.querySelectorAll('[data-action="data-mode"]'),
  stage: document.querySelector('.stage'),
  roommateDevice: document.querySelector('#roommate-device'),
  roommate: document.querySelector('#roommate-screen'),
  roommateLabel: document.querySelector('#roommate-label'),
  riderLabel: document.querySelector('#rider-label'),
};

const emptyResults = () => ({ restaurants: [], loading: false, error: null, hasMore: false, nextOffset: null });
const emptyMenu = () => ({ sections: [], loading: false, error: null, hasMore: false, page: 1 });

const state = {
  campus: null,
  dataMode: 'sample', // 'sample' | 'live'
  nightMode: true,
  reminder: true, // the timed walking reminder; off = usual pickup (the pilot's comparison group)
  kitchen: 'late', // what the kitchen update does in Sample mode (see KITCHEN in sim.js)
  autoPause: true,
  hostelId: null,
  liveStatus: { state: 'disconnected' },
  liveBusy: false,
  liveError: null,
  liveAddresses: [],
  liveAddressId: null,
  screen: 'home', // home | menu | cart | orders | tracking | done
  query: '',
  onlyBeforeCutoff: false,
  results: emptyResults(),
  restaurant: null,
  menu: emptyMenu(),
  cart: [],
  cartRestaurant: null,
  gateConfirmed: false, // the student confirmed gate pickup at checkout
  pendingCheckout: null, // Live mode: what checkout showed, kept until an order is picked
  activeOrders: { loading: false, error: null, list: [] },
  order: null,
  runs: [],
  story: null,
  caption: null,
  toast: null,
  scenario: 'single', // 'single' (one order) | 'roommate' (roommate pickup) | 'batch' (Menu by Request), Sample data only
  rm: freshRm(),
  rmRuns: [],
  bt: freshBt(),
  btRuns: [],
};

/** A new Menu by Request session. The run and the kitchen's quote carry over; the events don't. */
function freshBt(keep = {}) {
  return {
    run: 'fills',
    quote: { ...DEFAULT_QUOTE },
    day: todayAt('00:00'),
    events: [],
    seq: 0,
    tab: MEERA, // whose student phone is shown
    qty: 1,
    sheet: null, // the "before you approve" preview: { student, qty, slot, slotAt, leaveAt, ... }
    pinDraft: '',
    pinFor: null,
    story: null,
    moments: new Set(),
    recorded: false,
    ...keep,
  };
}

/** A new roommate session. Settings carry over; events, the story and the keypad don't. */
function freshRm(keep = {}) {
  return {
    run: 'ontime',
    payment: 'prepaid',
    wing: false,
    pick: 'kabir',
    events: [],
    sheet: false, // the collector's "I'm heading to the gate" choices are open
    pinDraft: '',
    pinFor: null,
    riderTab: null,
    story: null,
    moments: new Set(),
    recorded: false,
    ...keep,
  };
}

let clock = new SimClock(Date.now());

const isSample = () => state.dataMode === 'sample';
const hostel = () => state.campus.hostels.find((h) => h.id === state.hostelId) ?? state.campus.hostels[0];
const storyStart = () => todayAt(state.campus.cutoff, -22);

function showToast(text) {
  state.toast = { text, until: Date.now() + 2500 };
}

// ---- Deriving what to show ----------------------------------------------------------

function derive(now) {
  const o = state.order;
  if (!o) return null;
  return o.kind === 'sample' ? deriveSample(o, now, state.campus) : deriveLive(o, now);
}

function deriveLive(o, now) {
  const c = state.campus;
  const toGate = c.riderGateToHostelMin * MIN;
  const gateEta = o.doorEta != null ? o.doorEta - toGate : null;
  const firstGateEta = o.firstDoorEta != null ? o.firstDoorEta - toGate : null;
  const gateExpected = o.gateConfirmed || (gateEta != null ? afterLastEntry(gateEta, c) : afterLastEntry(now, c));
  const reminderOn = Boolean(o.nightMode && o.reminder && gateExpected);
  const plan = reminderOn && !o.leftAt && !o.atGateAt && !o.handoffAt ? leavePlan(gateEta, o.walkMin, now) : null;
  const alertActive = plan?.state === 'leave_now';
  const walkMs = (o.leftWalkMin ?? o.walkMin) * MIN;
  return {
    gateEta,
    firstGateEta,
    etaChanged: gateEta != null && firstGateEta != null && Math.abs(gateEta - firstGateEta) >= 2 * MIN,
    gateExpected,
    gatePickup: gateExpected,
    locked: Boolean(o.gateConfirmed),
    reminderOn,
    plan,
    leaveAt: plan?.leaveAt ?? null,
    alertActive,
    promptAt: alertActive ? o.notifiedAt ?? now : null,
    riderPhase: o.riderAtGateAt ? 'at_gate' : 'live',
    riderAtGate: o.riderAtGateAt,
    riderProgress: Number.isFinite(o.progress) ? Math.min(1, Math.max(0, o.progress / 100)) : null,
    studentPhase: o.handoffAt ? 'collected' : o.atGateAt ? 'at_gate' : o.leftAt ? 'walking' : 'in_hostel',
    studentAtGate: o.atGateAt ?? (o.leftAt ? o.leftAt + walkMs : null),
    studentProgress: o.atGateAt || o.handoffAt ? 1 : o.leftAt ? Math.min(1, (now - o.leftAt) / walkMs) : 0,
    done: Boolean(o.handoffAt),
  };
}

// ---- Main loop ---------------------------------------------------------------------

function pauseFor(text) {
  if (!state.autoPause || !clock.isSim || !clock.running) return;
  clock.pause();
  state.caption = text;
}

function checkMoments(d, now) {
  const o = state.order;
  if (!o || o.kind !== 'sample' || !d) return;
  const c = state.campus;
  const gate = c.gateName;
  const t = fmtTime(now);
  const once = (key, text) => {
    if (o.moments.has(key)) return;
    o.moments.add(key);
    pauseFor(text);
  };
  const night = o.nightMode && d.gateExpected;

  // The kitchen update, one minute after the order.
  if (now >= d.etaUpdateAt && KITCHEN[o.kitchen].shiftMin !== 0 && !o.moments.has('eta')) {
    let text;
    if (d.gateEta == null) {
      text = `${t} · The restaurant's ETA drops out. The meeting point stays on screen, but no timed prompt goes out until a fresh estimate arrives.`;
    } else if (!o.nightMode) {
      text =
        d.gateEta > d.firstGateEta
          ? `${t} · The kitchen is running late. The app shows a later arrival, but nothing about the gate.`
          : `${t} · The kitchen finished early: the rider should now get in before ${fmtHHMM(lastEntry(c))} and deliver to the door.`;
    } else if (d.gateEta < d.firstGateEta && d.alertActive) {
      o.moments.add('alert');
      text = `${t} · The kitchen finished early: the rider now reaches ${gate} around ${fmtTime(d.gateEta)}. The ${fmtTime(d.firstGateEta - o.walkMin * MIN)} leave time has already passed, so the student is told to leave now. The pickup stays locked at the gate.`;
    } else if (d.studentPhase !== 'in_hostel') {
      text = `${t} · The kitchen ${KITCHEN[o.kitchen].word}. The student is already on the way, so the app shows the revised rider ETA (${fmtTime(d.gateEta)}) and keeps their "on my way" status.`;
    } else if (d.reminderOn && d.leaveAt != null) {
      text = `${t} · The kitchen ${KITCHEN[o.kitchen].word}: the rider now reaches ${gate} around ${fmtTime(d.gateEta)}, so the reminder moves to ${fmtTime(d.leaveAt)}.`;
    } else {
      text = `${t} · The kitchen ${KITCHEN[o.kitchen].word}: the rider now reaches ${gate} around ${fmtTime(d.gateEta)}.`;
    }
    once('eta', text);
  }
  if (o.moments.has('eta') && d.gateEta != null && KITCHEN[o.kitchen].gapMin && night && d.reminderOn && d.leaveAt != null) {
    once('fresh', `${t} · A fresh ETA: the rider reaches ${gate} around ${fmtTime(d.gateEta)}, so the reminder is set for ${fmtTime(d.leaveAt)}.`);
  }
  if (d.alertActive) {
    once('alert', `${t} · Time to leave. The rider reaches ${gate} around ${fmtTime(d.gateEta)}, and the walk from ${o.hostelName} takes ${o.walkMin} minutes.`);
  }
  if (night && d.riderPhase === 'at_gate' && d.studentPhase === 'walking' && d.studentAtGate - d.riderAtGate >= 2 * MIN) {
    once(
      'rider',
      `${t} · The rider reaches ${gate} early and stays there, because the pickup is locked. Their screen shows the student arriving about ${fmtTime(d.studentAtGate)}, so the ${Math.round((d.studentAtGate - d.riderAtGate) / MIN)}-minute gap is visible before anyone calls.`,
    );
  }
  if (d.ringing) {
    once(
      'ring',
      o.nightMode
        ? `${t} · The student hadn't left yet, so the rider calls.`
        : `${t} · Without Night Mode, the rider is stuck at the gate and starts calling.`,
    );
  }
  if (d.done) {
    const r = d.result;
    const waits = `Rider waited ${fmtMinutes(r.riderWaitMin * MIN)}, student waited ${fmtMinutes(r.studentWaitMin * MIN)}, ${r.calls} ${r.calls === 1 ? 'call' : 'calls'}.`;
    let text;
    if (r.where === 'door') text = `${fmtTime(d.handoffAt)} · The rider got in before ${fmtHHMM(lastEntry(c))} and delivered to the door.`;
    else if (o.nightMode && o.badge) text = `${fmtTime(d.handoffAt)} · They find each other at the ${c.landmark.toLowerCase()} by the matching ${badgeLabel(o.badge)} badge. ${waits} The badge is retired.`;
    else text = `${fmtTime(d.handoffAt)} · Handed over at ${gate}. ${waits}${r.expected === 'hostel' ? ` At payment the student expected delivery to ${o.hostelName}.` : ''}`;
    once('done', text);
  }
}

function runStory(now) {
  const s = state.story;
  if (!s) return;
  while (s.i < s.steps.length && now >= s.steps[s.i].at) {
    s.steps[s.i++].run();
    if (!clock.running) return; // a step paused for narration
  }
  const o = state.order;
  if (!o || o.kind !== 'sample') return;
  const d = deriveSample(o, now, state.campus);
  if (d.alertActive) {
    // The student reacts to the alert after a few seconds.
    if (s.alertSeenAt == null) s.alertSeenAt = now;
    else if (now >= s.alertSeenAt + 10_000) onMyWay();
  }
  if (d.done) {
    state.story = null;
    clock.pause();
  }
}

function tick() {
  if (!state.campus) return;
  if (state.toast && Date.now() > state.toast.until) state.toast = null;
  if (isRoommate()) {
    tickRoommate();
    return;
  }
  if (isBatch()) {
    tickBatch();
    return;
  }

  checkMoments(derive(clock.now()), clock.now());
  runStory(clock.now());

  const now = clock.now();
  const d = derive(now);
  const o = state.order;
  if (o && d) recordPrompt(o, d, now);
  if (d?.done && o.kind === 'sample') {
    if (!o.recorded) {
      o.recorded = true;
      state.runs = [...state.runs.slice(-5), { nightMode: o.nightMode, reminder: o.reminder, kitchen: o.kitchen, ...d.result }];
    }
    if (state.screen === 'tracking') state.screen = 'done';
  }
  render(now, d);
}

// Saves when the walking prompt went out, with the gate ETA and walk it used
// (the pilot needs them). If a later ETA reschedules the prompt, the next one is saved.
function recordPrompt(o, d, now) {
  if (d.alertActive && !o.prompting) {
    o.prompting = true;
    o.notifiedAt = d.promptAt ?? now;
    o.gateEtaAtPrompt = d.gateEta;
    o.walkAtPrompt = o.walkMin;
  } else if (!d.alertActive && o.prompting && o.leftAt == null) {
    o.prompting = false;
  }
}

function render(now, d) {
  const ctx = { state, now, d, campus: state.campus, hostel: hostel(), clock };
  renderPanel(els.panel, ctx);
  renderStudent(els.student, ctx);
  freeRiderScreen();
  renderRider(els.rider, ctx);
  const hm = fmtTime(now).replace(/ [AP]M$/, '');
  els.times.forEach((el) => {
    if (el.textContent !== hm) el.textContent = hm;
  });
  const nightOn = state.order ? state.order.nightMode : state.nightMode;
  const label = nightOn ? 'Student · ordering app with Night Mode' : 'Student · ordering app today (Night Mode off)';
  setLabels(label, '', 'Rider · mock screen');
  showRoommatePhone(false);
}

// The other scenarios draw the rider phone from a skeleton; this one renders it whole.
function freeRiderScreen() {
  if (!els.rider.dataset.screen) return;
  delete els.rider.dataset.screen;
  els.rider.__html = undefined;
}

function setLabels(student, roommate, rider) {
  if (els.studentLabel.textContent !== student) els.studentLabel.textContent = student;
  if (els.roommateLabel.textContent !== roommate) els.roommateLabel.textContent = roommate;
  if (els.riderLabel.textContent !== rider) els.riderLabel.textContent = rider;
  els.modeButtons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.mode === state.dataMode)));
}

function showRoommatePhone(on) {
  if (els.roommateDevice.hidden === on) els.roommateDevice.hidden = !on;
  els.stage.classList.toggle('trio', on);
}

// ---- Roommate pickup (second Sample scenario) ------------------------------------------------

const isRoommate = () => isSample() && state.scenario === 'roommate';

// The scenario's hostel: Hostel B if the campus has one, else the longest walk.
const rmHostel = () => state.campus.hostels.find((h) => h.id === 'B') ?? [...state.campus.hostels].sort((a, b) => b.walkMin - a.walkMin)[0];

let rmCache = { key: null, sc: null };
function rmScenario() {
  const c = state.campus;
  const h = rmHostel();
  const base = todayAt(c.cutoff);
  const { run, payment, wing } = state.rm;
  const key = [run, payment, wing, base, h.id, h.name, h.walkMin, c.gateName].join('|');
  if (rmCache.key !== key) rmCache = { key, sc: buildScenario({ base, hostel: h, gate: c.gateName, run, payment, wing }) };
  return rmCache.sc;
}

const rmDerive = (now = clock.now()) => deriveRoommate(rmScenario(), state.rm.events, now);

/** Records a user action. Times never go backwards, so replaying the list gives the same outcome. */
function rmEvent(e) {
  const last = state.rm.events.at(-1)?.t ?? -Infinity;
  state.rm.events.push({ ...e, t: Math.max(clock.now(), last) });
}

function resetRm() {
  const { run, payment, wing } = state.rm;
  state.rm = freshRm({ run, payment, wing });
  state.caption = null;
  clearRmSession();
  clock.pause();
  clock.set(rmScenario().startAt);
}

function setScenario(s) {
  if (!isSample() || s === state.scenario || !['single', 'roommate', 'batch'].includes(s)) return;
  const was = state.scenario;
  state.scenario = s;
  state.story = null;
  state.caption = null;
  if (was === 'roommate') clearRmSession();
  if (was === 'batch') clearBtSession();
  if (s === 'roommate') resetRm();
  else if (s === 'batch') resetBt();
  else resetDemo();
}

function playRmStory() {
  resetRm();
  state.rm.story = { i: 0, steps: storyPlan(rmScenario()) };
  clock.play();
}

// Runs the autopilot steps that are due. Events are stamped with the step's
// own time, so the story plays out the same way at any speed.
function runRmStory(sc, now) {
  const s = state.rm.story;
  if (!s) return;
  while (s.i < s.steps.length && now >= s.steps[s.i].at) {
    const step = s.steps[s.i++];
    const t = step.at;
    if (step.ui?.sheet != null) {
      state.rm.sheet = step.ui.sheet;
      if (step.ui.sheet) state.rm.pick = sc.defaultOwnerId;
    }
    if (step.ui?.draft) {
      const d = deriveRoommate(sc, state.rm.events, t);
      state.rm.riderTab = null;
      state.rm.pinFor = step.ui.draft.orderId;
      state.rm.pinDraft = resolvePin(sc, d, step.ui.draft.orderId, step.ui.draft.pin);
    }
    for (const e of step.events ?? []) {
      const d = deriveRoommate(sc, state.rm.events, t);
      state.rm.events.push({ ...e, t, ...(e.pin ? { pin: resolvePin(sc, d, e.orderId, e.pin) } : {}) });
      if (e.type === 'confirm') state.rm.pinDraft = '';
    }
    if (step.note) {
      state.rm.moments.add(step.note);
      pauseFor(rmCaption(step.note, sc, deriveRoommate(sc, state.rm.events, t), t));
    }
    if (!clock.running) return;
  }
}

function rmCaption(note, sc, d, t) {
  const T = fmtTime(t);
  const gate = state.campus.gateName;
  const A = sc.orders[sc.collectorId];
  const B = sc.orders[sc.defaultOwnerId];
  const aEta = etaAt(A, sc.startAt);
  const bEta = etaAt(B, sc.startAt);
  switch (note) {
    case 'intro':
      return sc.run === 'same'
        ? `${T} · Rohan and Kabir share a room in ${sc.hostelName}. They ordered separately, both prepaid, with ${gate} pickup confirmed. One rider is bringing both bags, due at ${fmtTime(aEta)}.`
        : `${T} · Rohan and Kabir share a room in ${sc.hostelName}. They ordered separately, both prepaid, with ${gate} pickup confirmed. Rohan's rider is due at ${fmtTime(aEta)}, Kabir's at ${fmtTime(bEta)}.`;
    case 'offer':
      return `${T} · Rohan's reminder: leave now for the ${fmtTime(aEta)} rider. Kabir's bag is due at the same gate within ${CAP_MIN} minutes of Rohan's, so Rohan can offer to pick it up.`;
    case 'approved':
      return `${T} · Kabir approves for this order only. Kabir's own ${fmtTime(bEta - sc.walkMin * MIN)} reminder is on hold while the pass is active, and Rohan's phone shows Kabir's badge and a single-use PIN.`;
    case 'own':
      return sc.run === 'same'
        ? `${T} · The rider matches the badge and enters Rohan's own PIN. Kabir's bag stays pending: it needs its own PIN.`
        : `${T} · Rider 1 matches the badge and enters Rohan's own PIN, then leaves. Kabir's bag is still on its way.`;
    case 'pass': {
      const extra = d.bags.kabir.handedAt != null && d.bags.rohan.handedAt != null ? Math.round((d.bags.kabir.handedAt - d.bags.rohan.handedAt) / MIN) : 0;
      return sc.run === 'same'
        ? `${T} · The rider enters the pass PIN for Kabir's bag. One rider and one collector, but two separate confirmations.`
        : `${T} · Rider 2 sees "Approved collector · Rohan" and enters the pass PIN. Kabir's phone shows "Collected at ${gate} by Rohan". Rohan's stop was ${extra} minutes longer.`;
    }
    default:
      return T;
  }
}

// Pauses for things the system does on its own: undoing a pair, expiry, the
// owner's restored reminder and the end of the run.
function rmMoments(sc, d, now) {
  const m = state.rm.moments;
  const T = fmtTime(now);
  const once = (key, text) => {
    if (m.has(key)) return;
    m.add(key);
    pauseFor(text);
  };
  const p = d.pair;
  const owner = d.owner.name;
  const collector = d.collector.name;
  if (p?.end?.reason === 'late') {
    once(
      `late-${p.id}`,
      `${T} · ${owner}'s bag is now due ${fmtTime(d.owner.eta)}, after the ${fmtTime(d.deadline.at)} cap, so the pass is cancelled at once. ${collector} can head back with one bag. ${owner}'s reminder is back: leave at ${fmtTime(d.owner.plan?.leaveAt ?? now)}.`,
    );
  }
  if (p?.end?.reason === 'expired') {
    once(`expired-${p.id}`, `${fmtTime(p.end.at)} · Nobody collected ${owner}'s bag by the cap, so the pass expires. The bag stays with the rider for ${owner}.`);
  }
  if (p?.stage === 'ended' && p.approvedAt != null && d.owner.alertActive) {
    once(`owner-alert-${p.id}`, `${fmtTime(d.owner.promptAt ?? now)} · ${owner}'s reminder: leave now to meet the rider at ${fmtTime(d.owner.eta)}.`);
  }
  if (d.done) {
    const r = d.result;
    const waits = r.riderWaits.map((w) => `${Math.round(w.min)} min`).join(' and ');
    const text = r.paired
      ? `${fmtTime(d.doneAt)} · ${owner} taps "Received at hostel", which completes the handoff. Simulated: 1 trip to the gate instead of 2, ${collector}'s stop ${Math.round(r.collectorExtraMin)} min longer, rider waits ${waits}.`
      : `${fmtTime(d.doneAt)} · ${owner} collects with ${owner}'s own PIN. Simulated: 2 trips to the gate, rider waits ${waits}${
          r.outcome === 'late' ? `. Without the ${CAP_MIN}-minute cap, ${collector} would have waited at the gate until ${fmtTime(d.B.arriveAt)}` : ''
        }.`;
    once('done', text);
  }
}

function tickRoommate() {
  const sc = rmScenario();
  runRmStory(sc, clock.now());
  const now = clock.now();
  const d = deriveRoommate(sc, state.rm.events, now);
  rmMoments(sc, d, now);
  if (d.done && !state.rm.recorded) {
    state.rm.recorded = true;
    state.rmRuns = [...state.rmRuns.slice(-5), d.result];
  }
  if (d.done && state.rm.story) {
    state.rm.story = null;
    clock.pause();
  }
  saveRmSession(sc, now);
  renderRoommate(now, d, sc);
}

function renderRoommate(now, rd, sc) {
  const ctx = { state, now, rd, sc, campus: state.campus, clock };
  renderPanel(els.panel, ctx);
  renderCollector(els.student, ctx);
  renderOwner(els.roommate, ctx);
  renderRiders(els.rider, ctx);
  const hm = fmtTime(now).replace(/ [AP]M$/, '');
  els.times.forEach((el) => {
    if (el.textContent !== hm) el.textContent = hm;
  });
  const owner = sc.people[rd.owner.id];
  setLabels(
    `${sc.people[sc.collectorId].name} · collector`,
    `${owner.name} · ${owner.roommates.includes(sc.collectorId) ? 'roommate' : 'same wing'}, bag owner`,
    rd.riders.length > 1 ? 'Riders · mock screens' : 'Rider · mock screen',
  );
  showRoommatePhone(true);
}

// The session is saved in this browser, so a refresh replays the same events
// and can't bring back a pass that was used, cancelled or expired.
let rmSaved = null;
function saveRmSession(sc, now) {
  const { run, payment, wing, pick, events } = state.rm;
  const text = packSession({ run, payment, wing, pick, events, now: Math.floor(now / 1000) * 1000, base: sc.base });
  if (text === rmSaved) return;
  try {
    localStorage.setItem(SESSION_KEY, text);
    rmSaved = text;
  } catch {
    // Storage may be off (private window); the demo still runs.
  }
}

function clearRmSession() {
  rmSaved = null;
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // Nothing to clear.
  }
}

function restoreRmSession() {
  let saved = null;
  try {
    saved = unpackSession(localStorage.getItem(SESSION_KEY) ?? '');
  } catch {
    return false;
  }
  if (!saved) return false;
  // A session saved on another day moves to today's cutoff.
  const shift = saved.base != null ? todayAt(state.campus.cutoff) - saved.base : 0;
  state.scenario = 'roommate';
  state.rm = freshRm({
    run: saved.run,
    payment: saved.payment,
    wing: saved.wing,
    pick: saved.pick,
    events: saved.events.map((e) => ({ ...e, t: e.t + shift })),
  });
  const d = deriveRoommate(rmScenario(), state.rm.events, saved.now + shift);
  // Captions for what already happened stay quiet after a refresh.
  for (const key of ['late', 'expired', 'owner-alert']) d.pairs.forEach((p) => state.rm.moments.add(`${key}-${p.id}`));
  if (d.done) {
    state.rm.moments.add('done');
    state.rm.recorded = true;
  }
  clock = new SimClock(saved.now + shift);
  showToast(`Restored your roommate session at ${fmtTime(saved.now + shift)}`);
  return true;
}

// ---- Menu by Request (third Sample scenario) -------------------------------------------------

const isBatch = () => isSample() && state.scenario === 'batch';

let btCache = { key: null, sc: null };
function btScenario() {
  const c = state.campus;
  const key = [state.bt.run, state.bt.day, JSON.stringify(c.hostels), c.gateName, c.landmark].join('|');
  if (btCache.key !== key) btCache = { key, sc: buildBatch({ base: state.bt.day, campus: c, run: state.bt.run }) };
  return btCache.sc;
}

const btDerive = (now = clock.now()) => deriveBatch(btScenario(), state.bt.events, now);

/** Records a user action with the next sequence number. Times never go backwards. */
function btEvent(e, t = clock.now()) {
  const last = state.bt.events.at(-1)?.t ?? -Infinity;
  const seq = state.bt.seq++;
  const ev = { ...e, t: Math.max(t, last), seq, id: `e-${seq}` };
  state.bt.events.push(ev);
  return ev;
}

function resetBt() {
  const { run, quote } = state.bt;
  state.bt = freshBt({ run, quote });
  state.caption = null;
  clearBtSession();
  clock.pause();
  clock.set(btScenario().startAt);
}

const PREVIEW_REFUSED = {
  not_open: () => 'No offer is open.',
  closed: () => 'Reservations are closed.',
  limit: (p) => `The limit per student leaves room for ${p.allowed} more.`,
  sold_out: () => 'Sold out.',
  only_left: (p) => `Only ${p.left} left.`,
  no_slot: () => 'Every pickup slot is full.',
};

/** Opens "Before you approve" with the slot, walk and leave time the student would get now. */
function openSheet(student, qty, v) {
  const p = previewReserve(v, student, qty);
  if (!p.ok) {
    state.bt.sheet = null;
    showToast(PREVIEW_REFUSED[p.reason]?.(p) ?? 'Not available.');
    return null;
  }
  state.bt.sheet = { student, qty, ...p };
  state.bt.qty = qty;
  return state.bt.sheet;
}

function playBtStory() {
  const quote = { ...state.bt.quote };
  const issue = storyIssue(quote);
  if (issue) {
    showToast(issue);
    return;
  }
  resetBt();
  state.bt.story = { i: 0, quote, shown: null, steps: batchStoryPlan(btScenario(), quote) };
  clock.play();
}

// Runs the autopilot steps that are due. Events are stamped with the step's own
// time, so the story plays out the same way at any speed.
function runBtStory(sc, now) {
  const s = state.bt.story;
  if (!s) return;
  while (s.i < s.steps.length && now >= s.steps[s.i].at) {
    const step = s.steps[s.i++];
    const t = step.at;
    if (step.ui?.tab) state.bt.tab = step.ui.tab;
    if (step.ui?.sheet) s.shown = openSheet(state.bt.tab, step.ui.sheet, deriveBatch(sc, state.bt.events, t))?.slot ?? null;
    for (const e of step.events ?? []) {
      const v = deriveBatch(sc, state.bt.events, t);
      const ev = { ...e };
      if (ev.type === 'reserve' && ev.slot === 'preview') ev.slot = s.shown;
      if (ev.type === 'payment' && ev.ref === 'last') ev.ref = v.lastPaidRef;
      if (ev.type === 'scan' && ev.pin === 'own') {
        const bag = v.bags.find((b) => b.student === ev.student);
        ev.bagId = bag?.id ?? null;
        ev.pin = bag?.pin ?? '';
        delete ev.student;
        state.bt.pinFor = ev.bagId;
      }
      if (ev.type === 'reserve') ev.resId = `${ev.resId ?? ev.student}-${state.bt.seq}`.slice(0, 48);
      btEvent(ev, t);
    }
    if (step.ui?.sheet === null) state.bt.sheet = null;
    if (step.jump != null && step.jump > clock.now()) clock.set(step.jump);
    if (step.note) {
      const v = deriveBatch(sc, state.bt.events, t);
      for (const key of NOTE_MOMENTS[step.note] ?? []) state.bt.moments.add(key);
      pauseFor(btCaption(step.note, sc, v, t));
    }
    if (step.end) {
      state.bt.story = null;
      clock.pause();
      return;
    }
    if (!clock.running || step.jump != null) return;
  }
}

// Story notes that stand in for the captions manual play would show.
const NOTE_MOMENTS = { ticket: ['ticket'], filled: ['ticket'], closed: ['closed'], drop: ['drop'] };

const sumQty = (list) => list.reduce((n, r) => n + r.qty, 0);
const inr = (n) => `₹${Math.round(n).toLocaleString('en-IN')}`;

function btCaption(note, sc, v, t) {
  const T = fmtTime(t);
  const o = v.offer;
  const gate = state.campus.gateName;
  const meera = studentState(v, MEERA);
  const sh = state.bt.sheet;
  const dish = DISHES[state.bt.story?.quote.dish ?? state.bt.quote.dish]?.name ?? 'the dish';
  const failed = v.res.find((r) => r.status === 'failed');
  switch (note) {
    case 'intro':
      return `${T} · Sunday. The request board opens: students ask for a dish they'd like tonight. Asking is free and holds nothing.`;
    case 'requested':
      return `${T} · Meera asks for ${dish.toLowerCase()}. Nothing is charged or held; she'll be notified if a kitchen posts it.`;
    case 'demand': {
      const counts = [...v.board].sort((a, b) => b.students.length - a.students.length).map((d) => `${d.students.length} for ${d.name.toLowerCase()}`);
      return `${T} · The kitchen reads the board: ${counts.join(', ')} (sample counts). It answers the top request with an offer.`;
    }
    case 'posted':
      return `${T} · The kitchen posts ${o.dishName.toLowerCase()} at ${inr(o.price)} all-in: minimum ${o.min}, maximum ${o.max}, reservations until ${fmtTime(o.deadlineAt)}. The ${v.counts.requested} students who asked are notified, and the kitchen's reason for the minimum is on the offer.`;
    case 'preview':
      return sh
        ? `${T} · ${v.counts.active} of ${o.min} portions are reserved, nothing charged yet. Before approving ${inr(sh.total)}, Meera sees her pickup: ${fmtTime(sh.slotAt)} at ${gate}, a ${sh.walkMin}-minute walk, leave by ${fmtTime(sh.leaveAt)}.`
        : `${T} · Meera opens the offer.`;
    case 'ticket':
      return `${T} · Meera's 2 portions bring the total to ${o.min}, so every hold is charged at once and the kitchen gets one prep ticket for ${v.ticket?.qty ?? v.counts.paid} portions.`;
    case 'held':
      return `${T} · Meera's 2 portions make ${v.counts.active} reserved, ${o.min - v.counts.active} short of ${o.min}. Nothing is charged yet.`;
    case 'failed':
      return `${T} · The minimum is reached and payments are taken, but ${failed ? sc.people[failed.student].name : 'one student'}'s card fails: ${v.counts.paid} paid, no ticket yet. Meera's phone: "${inr(meera.paidQty * o.price)} paid · ${o.min - v.counts.paid} more ${o.min - v.counts.paid === 1 ? 'portion' : 'portions'} needed by ${fmtTime(o.deadlineAt)}".`;
    case 'filled': {
      const late = [...v.res].reverse().find((r) => r.status === 'paid' && r.student !== MEERA);
      return `${T} · ${late ? sc.people[late.student].name : 'A student'} reserves 1 and is charged at once, taking the place the failed payment freed: ${v.counts.paid} paid, and the prep ticket is issued.`;
    }
    case 'replay':
      return `${T} · The last payment arrives a second time. It's ignored: no second charge, and still one prep ticket.`;
    case 'closed': {
      if (v.outcome === 'ran') {
        return `${T} · Reservations close. The ticket is frozen at ${v.ticket.qty} portions and ${v.bags.length} bags are labelled by slot, each with its own PIN and badge.`;
      }
      if (v.refunds.length) {
        const paidQty = sumQty(v.res.filter((r) => r.status === 'refunded'));
        return `${T} · Nobody filled the gap: the batch expires at ${paidQty}/${o.min} and ${inr(v.money.refunded)} is refunded (simulated). Net charged ${inr(v.money.net)}, no ticket.`;
      }
      const heldQty = sumQty(v.res.filter((r) => r.status === 'released'));
      return `${T} · Reservations close at ${heldQty}/${o.min}. Every hold is released and nobody is charged. Each student sees that the batch didn't reach ${o.min}.`;
    }
    case 'aisha': {
      const a = studentState(v, AISHA);
      return `${T} · Aisha's bag is in the ${fmtTime(a.slotAt)} slot and her walk from ${a.hostelName} takes ${a.walkMin} minutes, so her reminder goes out now.`;
    }
    case 'drop':
      return `${T} · The rider reaches ${gate} with ${v.bags.length} bags, ${DROP_BEFORE_MIN} minutes before the first slot.`;
    case 'transfer':
      return `${T} · The rider hands every bag to ${ATTENDANT}, the gate attendant, and leaves after ${Math.round((v.transferAt - v.arrivedAt) / MIN)} minutes. Each bag still needs its own PIN.`;
    case 'reminder':
      return `${T} · Meera's reminder: leave now for the ${fmtTime(meera.slotAt)} slot. It's a ${meera.walkMin}-minute walk from ${meera.hostelName}.`;
    case 'collected':
      return `${T} · ${ATTENDANT} matches Meera's ${badgeLabel(meera.bag.badge)} badge and enters her PIN: bag #${meera.bag.label} is collected.`;
    case 'repeat':
      return `${T} · The same PIN is entered again. It's refused and shows the original ${fmtTime(meera.bag.collectedAt)} collection, so a bag can't be handed over twice.`;
    default:
      return T;
  }
}

// Pauses for what happens on its own when you play without the story.
function btMoments(sc, v, now) {
  const m = state.bt.moments;
  const once = (key, text) => {
    if (m.has(key)) return;
    m.add(key);
    pauseFor(text);
  };
  const o = v.offer;
  if (!o) return;
  if (v.ticket) once('ticket', `${fmtTime(v.ticket.issuedAt)} · ${v.ticket.qty} portions are paid, the minimum of ${o.min}: the kitchen gets one prep ticket.`);
  if (v.closedAt) once('closed', btCaption('closed', sc, v, v.closedAt));
  if (v.arrivedAt) once('drop', btCaption('drop', sc, v, v.arrivedAt));
  if (v.endedAt && v.outcome === 'ran') {
    const left = v.bags.filter((b) => b.notCollected).length;
    once(
      'end',
      `${fmtTime(v.endedAt)} · Pickup closes. ${v.result.collected} of ${v.bags.length} bags collected${left ? `; ${left} not collected, kept by ${v.transferAt ? ATTENDANT : 'the rider'}. No automatic refund` : ''}.`,
    );
  }
}

function tickBatch() {
  const sc = btScenario();
  runBtStory(sc, clock.now());
  const now = clock.now();
  const v = deriveBatch(sc, state.bt.events, now);
  if (!state.bt.story) btMoments(sc, v, now);
  if (state.bt.sheet && v.phase !== 'open') state.bt.sheet = null;
  if (v.done && !state.bt.recorded) {
    state.bt.recorded = true;
    state.btRuns = [...state.btRuns.slice(-5), v.result];
  }
  saveBtSession(sc, now);
  renderBatch(now, v, sc);
}

function renderBatch(now, v, sc) {
  const ctx = { state, now, v, sc, campus: state.campus, clock };
  renderPanel(els.panel, ctx);
  renderBatchStudent(els.student, ctx);
  renderKitchen(els.roommate, ctx);
  renderGate(els.rider, ctx);
  const hm = fmtTime(now).replace(/ [AP]M$/, '');
  els.times.forEach((el) => {
    if (el.textContent !== hm) el.textContent = hm;
  });
  const p = sc.people[state.bt.tab];
  setLabels(`${p.name} · student, ${p.hostelName}`, 'Kitchen · partner app (mock)', v.transferAt ? `${ATTENDANT} · gate attendant (mock)` : 'Rider · mock screen');
  showRoommatePhone(true);
}

/** Students who haven't reserved yet, for the panel's test controls. Aisha is kept for the story. */
function freeStudents(v, sc) {
  const used = new Set(v.res.map((r) => r.student));
  return sc.pool.filter((id) => !used.has(id) && id !== AISHA);
}

function addReservation() {
  const sc = btScenario();
  const v = btDerive();
  if (v.phase !== 'open') return showToast('Reservations are not open.');
  const id = freeStudents(v, sc)[0];
  if (!id) return showToast('Every sample student has reserved.');
  btEvent({ type: 'reserve', student: id, qty: 1, resId: `${id}-${state.bt.seq}` });
  showToast(`${sc.people[id].name} reserves 1 portion`);
}

// Fills to one below the maximum, then two students ask for the last portion in the same second.
function raceForLast() {
  const sc = btScenario();
  const t = clock.now();
  let v = btDerive(t);
  const o = v.offer;
  if (v.phase !== 'open' || v.counts.left < 1) return showToast('Reservations are not open.');
  for (const id of freeStudents(v, sc)) {
    if (v.counts.left <= 1) break;
    btEvent({ type: 'reserve', student: id, qty: Math.min(o.perBuyer, v.counts.left - 1), resId: `${id}-${state.bt.seq}` }, t);
    v = btDerive(t);
  }
  const [a, b] = freeStudents(v, sc);
  if (v.counts.left !== 1 || !b) return showToast('Could not set up the race.');
  const ea = btEvent({ type: 'reserve', student: a, qty: 1, resId: `${a}-${state.bt.seq}` }, t);
  const eb = btEvent({ type: 'reserve', student: b, qty: 1, resId: `${b}-${state.bt.seq}` }, ea.t);
  showToast(`${sc.people[a].name} (#${ea.seq}) and ${sc.people[b].name} (#${eb.seq}) ask for the last portion in the same second`);
}

const QUOTE_NUMBERS = new Set(['price', 'min', 'max', 'perBuyer', 'slots']);
function setQuoteField(field, value) {
  const q = state.bt.quote;
  if (!(field in DEFAULT_QUOTE)) return;
  if (QUOTE_NUMBERS.has(field)) q[field] = String(value).trim() === '' ? NaN : Number(value);
  else if (field === 'dish') {
    if (!DISHES[value]) return;
    if (q.portion === DISHES[q.dish]?.portion) q.portion = DISHES[value].portion;
    q.dish = value;
  } else q[field] = String(value).slice(0, field === 'reason' ? 240 : 60);
}

// The session is saved in this browser, so a refresh replays the same events:
// it can't charge twice or bring back a released hold.
let btSaved = null;
function saveBtSession(sc, now) {
  const { run, quote, events, seq } = state.bt;
  const text = packBatchSession({ run, quote, events, seq, now: Math.floor(now / 1000) * 1000, day: sc.day });
  if (text === btSaved) return;
  try {
    localStorage.setItem(BATCH_KEY, text);
    btSaved = text;
  } catch {
    // Storage may be off (private window); the demo still runs.
  }
}

function clearBtSession() {
  btSaved = null;
  try {
    localStorage.removeItem(BATCH_KEY);
  } catch {
    // Nothing to clear.
  }
}

function restoreBtSession() {
  let saved = null;
  try {
    saved = unpackBatchSession(localStorage.getItem(BATCH_KEY) ?? '');
  } catch {
    return false;
  }
  if (!saved) return false;
  // A session saved on another day moves to today.
  const day = todayAt('00:00');
  const shift = day - saved.day;
  state.scenario = 'batch';
  state.bt = freshBt({ run: saved.run, quote: saved.quote, day, seq: saved.seq, events: saved.events.map((e) => ({ ...e, t: e.t + shift })) });
  const now = saved.now + shift;
  const v = deriveBatch(btScenario(), state.bt.events, now);
  // Captions for what already happened stay quiet after a refresh.
  if (v.ticket) state.bt.moments.add('ticket');
  if (v.closedAt) state.bt.moments.add('closed');
  if (v.arrivedAt) state.bt.moments.add('drop');
  if (v.endedAt) state.bt.moments.add('end');
  if (v.done) state.bt.recorded = true;
  clock = new SimClock(now);
  showToast(`Restored your Menu by Request session at ${fmtTime(now)}`);
  return true;
}

// ---- Resetting -------------------------------------------------------------------------

function resetApp() {
  stopLivePolling();
  Object.assign(state, {
    screen: 'home',
    query: '',
    onlyBeforeCutoff: false,
    restaurant: null,
    menu: emptyMenu(),
    cart: [],
    cartRestaurant: null,
    gateConfirmed: false,
    pendingCheckout: null,
    order: null,
    activeOrders: { loading: false, error: null, list: [] },
  });
  const input = document.querySelector('#q');
  if (input) input.value = '';
  state.results = isSample() ? { ...emptyResults(), ...normRestaurants(sampleSearch('')) } : emptyResults();
}

function resetDemo() {
  state.story = null;
  state.caption = null;
  if (clock.isSim) {
    clock.pause();
    clock.set(storyStart());
  }
  resetApp();
}

function newOrder() {
  stopLivePolling();
  Object.assign(state, { order: null, screen: 'home', cart: [], cartRestaurant: null, gateConfirmed: false, pendingCheckout: null, caption: null });
}

function playStory() {
  if (!isSample()) return;
  resetDemo();
  const start = storyStart();
  const sec = 1000;
  state.story = {
    i: 0,
    alertSeenAt: null,
    steps: [
      { at: start + 10 * sec, run: () => openRestaurant(STORY.restaurantId) },
      { at: start + 30 * sec, run: () => addToCart(STORY.itemIds[0]) },
      { at: start + 45 * sec, run: () => addToCart(STORY.itemIds[1]) },
      {
        at: start + 100 * sec,
        run: () => {
          openCart();
          const c = state.campus;
          const h = hostel();
          const w = arrivalWindow(state.cartRestaurant, clock.now(), c);
          const t = fmtTime(clock.now());
          pauseFor(
            !state.nightMode
              ? `${t} · Checkout without Night Mode: nothing mentions the gate, so the student expects delivery to ${h.name}.`
              : w && w.kind !== 'door'
                ? `${t} · Checkout. The rider should reach ${c.gateName} around ${fmtTime(w.typical)}, after the ${fmtHHMM(lastEntry(c))} last entry. Before paying, the student sees the rule, the ${h.walkMin}-minute walk from ${h.name} and the meeting point.`
                : `${t} · Checkout. This order reaches campus before the last entry, so there's no gate warning.`,
          );
        },
      },
      {
        at: start + 110 * sec,
        run: () => {
          if (checkoutWarning(state, clock.now(), state.campus)) state.gateConfirmed = true;
        },
      },
      {
        at: start + 120 * sec,
        run: () => {
          placeOrder();
          const o = state.order;
          if (o?.gateConfirmed && o.badge) {
            pauseFor(
              `${fmtTime(clock.now())} · Order placed with ${meetingPoint(state.campus)} confirmed. The pickup is now locked on both phones, and both show the badge "${badgeLabel(o.badge)}".`,
            );
          }
        },
      },
    ],
  };
  clock.play();
}

// ---- Browsing and cart --------------------------------------------------------------------

let searchSeq = 0;
let searchTimer = null;

async function runSearch(query, append = false) {
  state.query = query;
  if (isSample()) {
    state.results = { ...emptyResults(), ...normRestaurants(sampleSearch(query)) };
    return;
  }
  if (!query || state.liveStatus.state !== 'connected') {
    state.results = emptyResults();
    return;
  }
  const seq = ++searchSeq;
  const prev = state.results;
  state.results = { ...prev, loading: true, error: null, restaurants: append ? prev.restaurants : [] };
  tick();
  try {
    const n = normRestaurants(
      await liveApi.search(query, state.liveAddressId ?? undefined, append ? prev.nextOffset ?? undefined : undefined),
    );
    if (seq !== searchSeq) return;
    state.results = { ...emptyResults(), ...n, restaurants: append ? [...prev.restaurants, ...n.restaurants] : n.restaurants };
  } catch (err) {
    if (seq !== searchSeq) return;
    state.results = { ...state.results, loading: false, error: err.message };
    await liveFailed(err);
  }
}

async function openRestaurant(id) {
  const r = state.results.restaurants.find((x) => x.id === id);
  if (!r) return;
  state.restaurant = r;
  state.screen = 'menu';
  if (isSample()) {
    state.menu = { ...emptyMenu(), ...normMenu(sampleMenu(id), r.costForTwo) };
    return;
  }
  state.menu = { ...emptyMenu(), loading: true };
  tick();
  await loadMenuPage(1);
}

async function loadMenuPage(page) {
  const r = state.restaurant;
  if (!r || isSample()) return;
  state.menu = { ...state.menu, loading: true, error: null };
  try {
    const m = normMenu(await liveApi.menu(r.id, state.liveAddressId ?? undefined, page), r.costForTwo);
    if (state.restaurant !== r) return;
    state.menu = {
      ...emptyMenu(),
      sections: page === 1 ? m.sections : mergeSections(state.menu.sections, m.sections),
      page: m.page,
      hasMore: m.hasMore,
    };
  } catch (err) {
    state.menu = { ...state.menu, loading: false, error: err.message };
    await liveFailed(err);
  }
}

function mergeSections(existing, more) {
  const out = existing.map((s) => ({ ...s, items: [...s.items] }));
  for (const s of more) {
    const same = out.find((x) => x.title === s.title);
    if (same) same.items.push(...s.items);
    else out.push(s);
  }
  return out;
}

function addToCart(itemId) {
  const item = state.menu.sections.flatMap((s) => s.items).find((i) => i.id === itemId);
  if (!item || item.price == null || !state.restaurant) return;
  if (state.cartRestaurant?.id !== state.restaurant.id) {
    if (state.cart.length) showToast(`Started a new cart for ${state.restaurant.name}`);
    state.cart = [];
    state.cartRestaurant = state.restaurant;
    state.gateConfirmed = false;
  }
  const line = state.cart.find((l) => l.id === itemId);
  if (line) line.qty += 1;
  else state.cart.push({ id: item.id, name: item.name, price: item.price, isVeg: item.isVeg, qty: 1 });
}

function changeQty(itemId, delta) {
  const line = state.cart.find((l) => l.id === itemId);
  if (!line) {
    if (delta > 0) addToCart(itemId);
    return;
  }
  line.qty += delta;
  if (line.qty <= 0) state.cart = state.cart.filter((l) => l !== line);
  if (!state.cart.length) {
    state.cartRestaurant = null;
    state.gateConfirmed = false;
    if (state.screen === 'cart') state.screen = state.restaurant ? 'menu' : 'home';
  }
}

function openCart() {
  if (state.cart.length) state.screen = 'cart';
}

function back(to) {
  if (to === 'menu' && (!state.restaurant || state.restaurant.id !== state.cartRestaurant?.id)) to = 'home';
  state.screen = to;
}

function placeOrder() {
  const now = clock.now();
  if (!state.cart.length) return;
  const warning = checkoutWarning(state, now, state.campus);
  if (warning && !state.gateConfirmed) return;
  const confirmed = Boolean(warning && state.gateConfirmed);
  if (!isSample()) {
    state.pendingCheckout = { warningShown: Boolean(warning), gateConfirmed: confirmed };
    state.screen = 'orders';
    loadActiveOrders();
    return;
  }
  const h = hostel();
  state.order = newSampleOrder({
    placedAt: now,
    restaurant: state.cartRestaurant,
    items: state.cart.map((l) => ({ ...l })),
    itemTotal: state.cart.reduce((n, l) => n + l.price * l.qty, 0),
    nightMode: state.nightMode,
    reminder: state.reminder,
    gateConfirmed: confirmed,
    // Distinct from the other pickups already waiting at the booth in the demo.
    badge: state.nightMode ? assignBadge(SAMPLE_GATE_BADGES, 0) : null,
    campus: state.campus,
    hostel: h,
    walkMin: h.walkMin,
    kitchen: state.kitchen,
  });
  state.order.moments = new Set();
  state.screen = 'tracking';
}

// ---- During delivery ------------------------------------------------------------------------

function onMyWay() {
  const o = state.order;
  if (!o || o.leftAt != null) return;
  const now = clock.now();
  const d = derive(now);
  if (o.kind === 'sample' && d.leftAt != null) return; // already walking after the rider's call
  o.leftAt = now;
  o.leftWalkMin = o.walkMin;
  o.gateEtaAtLeave = d?.gateEta ?? null;
}

function changeWalk(delta) {
  const o = state.order;
  if (!o || o.leftAt != null) return;
  if (o.kind === 'sample' && deriveSample(o, clock.now(), state.campus).leftAt != null) return;
  o.walkMin = Math.min(60, Math.max(1, o.walkMin + delta));
}

function confirmGate() {
  const o = state.order;
  if (o?.nightMode) o.gateConfirmed = true;
}

const LOG_TIMES = ['riderAtGateAt', 'leftAt', 'atGateAt', 'handoffAt'];
const LOG_CHOICES = { expectedPickup: ['hostel', 'gate', 'no_answer'], actualPickup: ['hostel', 'gate'] };
const LOG_CALLS = ['timingCalls', 'findingCalls'];

/** Field test: record the current time for one observation. Unrecorded ones stay "missing". */
function logNow(field) {
  const o = state.order;
  if (!o || o.kind !== 'live' || o[field] || !LOG_TIMES.includes(field)) return;
  if (field === 'leftAt') return onMyWay();
  o[field] = Date.now();
  if (field === 'handoffAt') {
    stopLivePolling();
    state.screen = 'done';
  }
}

/** Field test: pick an answer; pressing it again clears it. */
function logSet(field, value) {
  const o = state.order;
  if (!o || o.kind !== 'live' || !LOG_CHOICES[field]?.includes(value)) return;
  o[field] = o[field] === value ? null : value;
}

function changeCalls(field, delta) {
  const o = state.order;
  if (o?.kind === 'live' && LOG_CALLS.includes(field)) o[field] = Math.max(0, o[field] + delta);
}

async function copyLog() {
  const o = state.order;
  if (!o || o.kind !== 'live') return;
  const missing = 'missing';
  const t = (ts) => (ts ? fmtTime(ts) : missing);
  const mins = (from, to) => (from && to ? Math.max(0, Math.round((to - from) / MIN)) : missing);
  const inReminder = o.nightMode && o.reminder;
  const d = new Date(o.trackedAt);
  const cells = [
    `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    o.orderId,
    o.warningShown == null ? missing : o.warningShown ? 'warning' : 'ordinary',
    !o.nightMode ? 'night mode off' : o.reminder ? 'reminder' : 'usual pickup',
    o.hostelName,
    o.expectedPickup ?? missing,
    o.actualPickup ?? missing,
    o.walkAtPrompt ?? o.leftWalkMin ?? o.walkMin,
    inReminder ? t(o.notifiedAt) : 'n/a',
    inReminder ? (o.notifiedAt ? (o.gateEtaAtPrompt ? fmtTime(o.gateEtaAtPrompt) : 'none') : missing) : 'n/a',
    t(o.riderAtGateAt),
    t(o.leftAt),
    t(o.atGateAt),
    t(o.handoffAt),
    mins(o.riderAtGateAt, o.handoffAt),
    mins(o.atGateAt, o.handoffAt),
    o.timingCalls,
    o.findingCalls,
  ];
  // Tab-separated, so each value lands in its own cell when pasted into a sheet.
  const row = cells.map((c) => String(c).replace(/[\t\n\r]/g, ' ')).join('\t');
  try {
    await navigator.clipboard.writeText(row);
    showToast('Copied. Paste it into your sheet.');
  } catch {
    showToast("Couldn't copy. Note the times by hand.");
  }
}

// ---- Live Swiggy --------------------------------------------------------------------------

let signInTimer = null;
let pollTimer = null;

async function liveFailed(err) {
  if (err.status === 401 || err.status === 409) {
    try {
      state.liveStatus = await liveApi.status();
    } catch {
      // Keep the last known status.
    }
  }
}

async function connectLive() {
  state.liveBusy = true;
  state.liveError = null;
  tick();
  try {
    const s = await liveApi.connect();
    state.liveStatus = s;
    if (s.state === 'awaiting_sign_in' && /^https:\/\//.test(s.authUrl ?? '')) {
      window.open(s.authUrl, '_blank', 'noopener');
      watchSignIn();
    } else if (s.state === 'connected') {
      await onLiveConnected();
    }
  } catch (err) {
    state.liveError = err.message;
  }
  state.liveBusy = false;
}

function watchSignIn() {
  clearInterval(signInTimer);
  const started = Date.now();
  signInTimer = setInterval(async () => {
    if (Date.now() - started > 10 * MIN) {
      clearInterval(signInTimer);
      return;
    }
    try {
      const s = await liveApi.status();
      if (s.state === state.liveStatus.state) return;
      state.liveStatus = s;
      if (s.state !== 'awaiting_sign_in') clearInterval(signInTimer);
      if (s.state === 'connected') await onLiveConnected();
      tick();
    } catch {
      // Try again on the next interval.
    }
  }, 2000);
}

async function onLiveConnected() {
  state.liveError = null;
  try {
    const data = await liveApi.addresses();
    state.liveAddresses = (data?.addresses ?? [])
      .filter((a) => a?.id)
      .map((a) => {
        const line = String(a.addressLine ?? '').slice(0, 32);
        return { id: a.id, label: a.addressTag ? `${a.addressTag} · ${line}` : line || 'Saved address' };
      });
    const preferred = data?.resolution?.defaultAddressId;
    state.liveAddressId = state.liveAddresses.some((a) => a.id === preferred) ? preferred : state.liveAddresses[0]?.id ?? null;
  } catch (err) {
    state.liveError = err.message;
    await liveFailed(err);
  }
}

async function disconnectLive() {
  clearInterval(signInTimer);
  try {
    state.liveStatus = await liveApi.disconnect();
  } catch (err) {
    state.liveError = err.message;
  }
  state.liveAddresses = [];
  state.liveAddressId = null;
  resetApp();
}

async function loadActiveOrders() {
  state.activeOrders = { loading: true, error: null, list: [] };
  tick();
  try {
    state.activeOrders = { loading: false, error: null, list: normOrders(await liveApi.orders()) };
  } catch (err) {
    state.activeOrders = { loading: false, error: err.message, list: [] };
    await liveFailed(err);
  }
}

function trackLiveOrder(orderId) {
  const summary = state.activeOrders.list.find((o) => String(o.orderId) === orderId);
  if (!summary) return;
  const h = hostel();
  const checkout = state.pendingCheckout; // null when the order was picked without the checkout screen
  state.pendingCheckout = null;
  const doorEta = arrivalFromEtaText(summary.etaText, Date.now());
  state.order = {
    kind: 'live',
    id: String(orderId).slice(-6),
    orderId: String(orderId),
    trackedAt: Date.now(),
    restaurantName: summary.title,
    hostelName: h.name,
    walkMin: h.walkMin,
    nightMode: state.nightMode,
    reminder: state.nightMode && state.reminder,
    gateConfirmed: Boolean(state.nightMode && checkout?.gateConfirmed),
    warningShown: checkout ? checkout.warningShown : null,
    badge: state.nightMode ? assignBadge([], seedFrom(orderId)) : null,
    etaText: summary.etaText,
    statusText: summary.status,
    progress: summary.progress,
    doorEta,
    firstDoorEta: doorEta,
    // Field test observations; null means not recorded yet.
    expectedPickup: null,
    actualPickup: null,
    riderAtGateAt: null,
    leftAt: null,
    leftWalkMin: null,
    atGateAt: null,
    handoffAt: null,
    gateEtaAtLeave: null,
    notifiedAt: null,
    gateEtaAtPrompt: null,
    walkAtPrompt: null,
    prompting: false,
    timingCalls: 0,
    findingCalls: 0,
    error: null,
    moments: new Set(),
  };
  state.screen = 'tracking';
  pollLive(state.order);
}

function stopLivePolling() {
  clearTimeout(pollTimer);
  pollTimer = null;
}

// Reads the order's ETA: get_food_delivery_status first (exact time), falling
// back to track_food_order's ETA text when live ETA isn't available.
async function pollLive(o) {
  if (state.order !== o || o.handoffAt) return;
  let delaySec = 15;
  try {
    if (!o.trackOnly) {
      const s = normDeliveryStatus(await liveApi.deliveryStatus(o.orderId));
      if (s.disabled || s.deliveryBy == null) {
        o.trackOnly = true;
      } else {
        const skew = s.serverNow != null ? s.serverNow - Date.now() : 0;
        Object.assign(o, {
          doorEta: s.deliveryBy - skew,
          etaText: s.etaText ?? o.etaText,
          statusText: s.statusText ?? o.statusText,
          delivered: s.delivered,
          cancelled: s.cancelled,
        });
        delaySec = Math.max(10, s.pollIntervalSec ?? 15);
      }
    }
    if (o.trackOnly) {
      const t = normOrders(await liveApi.track(o.orderId))[0];
      if (t) {
        const eta = arrivalFromEtaText(t.etaText, Date.now());
        Object.assign(o, { etaText: t.etaText, statusText: t.status || t.subtitle, progress: t.progress });
        if (eta) o.doorEta = eta;
      } else {
        o.ended = true;
      }
    }
    if (o.firstDoorEta == null && o.doorEta != null) o.firstDoorEta = o.doorEta;
    o.error = null;
  } catch (err) {
    o.error = err.message;
    delaySec = 20;
    await liveFailed(err);
  }
  if (state.order !== o) return;
  if (!o.delivered && !o.cancelled && !o.ended && !o.handoffAt) pollTimer = setTimeout(() => pollLive(o), delaySec * 1000);
  tick();
}

async function setDataMode(mode) {
  if (mode === state.dataMode) return;
  state.story = null;
  state.caption = null;
  clearInterval(signInTimer);
  state.dataMode = mode;
  state.scenario = 'single'; // the roommate and batch scenarios are Sample data only
  state.rm = freshRm({ run: state.rm.run, payment: state.rm.payment, wing: state.rm.wing });
  clearRmSession();
  state.bt = freshBt({ run: state.bt.run, quote: state.bt.quote });
  clearBtSession();
  if (mode === 'live') {
    clock = new RealClock();
    resetApp();
    tick();
    try {
      state.liveStatus = await liveApi.status();
    } catch (err) {
      state.liveError = err.message;
    }
    if (state.liveStatus.state === 'connected') await onLiveConnected();
    else if (state.liveStatus.state === 'awaiting_sign_in') watchSignIn();
  } else {
    clock = new SimClock(storyStart());
    resetApp();
  }
  const url = new URL(location.href);
  url.searchParams.set('mode', mode);
  url.searchParams.delete('live');
  history.replaceState(null, '', url);
}

// ---- Events -------------------------------------------------------------------------------

const actions = {
  'data-mode': (el) => setDataMode(el.dataset.mode),
  play: () => {
    state.caption = null;
    clock.play();
  },
  pause: () => clock.pause(),
  reset: () => (isRoommate() ? resetRm() : isBatch() ? resetBt() : resetDemo()),
  story: () => playStory(),
  nightmode: (el) => {
    state.nightMode = el.dataset.on === '1';
  },
  reminder: (el) => {
    state.reminder = el.dataset.on === '1';
  },
  'coin-flip': () => {
    state.reminder = Math.random() < 0.5;
    showToast(state.reminder ? 'Coin flip: timed reminder for the next order' : 'Coin flip: usual pickup for the next order');
  },
  chip: (el) => {
    const input = document.querySelector('#q');
    if (input) input.value = el.dataset.q;
    return runSearch(el.dataset.q);
  },
  'toggle-before': () => {
    state.onlyBeforeCutoff = !state.onlyBeforeCutoff;
  },
  'show-before': () => {
    state.onlyBeforeCutoff = true;
    state.screen = 'home';
  },
  'more-results': () => runSearch(state.query, true),
  'open-restaurant': (el) => openRestaurant(el.dataset.id),
  'more-menu': () => loadMenuPage(state.menu.page + 1),
  back: (el) => back(el.dataset.to),
  add: (el) => addToCart(el.dataset.id),
  inc: (el) => changeQty(el.dataset.id, 1),
  dec: (el) => changeQty(el.dataset.id, -1),
  'open-cart': () => openCart(),
  'place-order': () => placeOrder(),
  'walk-dec': () => changeWalk(-1),
  'walk-inc': () => changeWalk(1),
  'on-my-way': () => onMyWay(),
  'confirm-gate': () => confirmGate(),
  'log-now': (el) => logNow(el.dataset.field),
  'log-set': (el) => logSet(el.dataset.field, el.dataset.value),
  'calls-inc': (el) => changeCalls(el.dataset.field, 1),
  'calls-dec': (el) => changeCalls(el.dataset.field, -1),
  'copy-log': () => copyLog(),
  'new-order': () => newOrder(),
  'clear-runs': () => {
    state.runs = [];
  },
  'live-connect': () => connectLive(),
  'live-disconnect': () => disconnectLive(),
  'live-cancel': () => disconnectLive(),
  'open-orders': () => {
    state.screen = 'orders';
    return loadActiveOrders();
  },
  'refresh-orders': () => loadActiveOrders(),
  'track-order': (el) => trackLiveOrder(el.dataset.id),
  scenario: (el) => setScenario(el.dataset.s),
  'rm-story': () => playRmStory(),
  'rm-sheet': (el) => {
    state.rm.sheet = el.dataset.open === '1';
  },
  'rm-pick': (el) => {
    state.rm.pick = el.dataset.id;
  },
  'rm-go': (el) => {
    const pick = pickedCandidate(state, rmDerive());
    rmEvent({ type: 'leave', who: rmScenario().collectorId });
    if (el.dataset.offer === '1' && pick) rmEvent({ type: 'offer', to: pick.personId });
    state.rm.sheet = false;
  },
  'rm-offer': () => {
    const pick = pickedCandidate(state, rmDerive());
    if (pick) rmEvent({ type: 'offer', to: pick.personId });
  },
  'rm-cancel': () => rmEvent({ type: 'cancel', by: rmScenario().collectorId }),
  'rm-approve': () => rmEvent({ type: 'approve', by: rmDerive().owner.id }),
  'rm-decline': () => rmEvent({ type: 'decline', by: rmDerive().owner.id }),
  'rm-withdraw': () => rmEvent({ type: 'withdraw', by: rmDerive().owner.id }),
  'rm-leave': (el) => rmEvent({ type: 'leave', who: el.dataset.who }),
  'rm-walkback': () => rmEvent({ type: 'walkback', by: rmScenario().collectorId }),
  'rm-received': () => rmEvent({ type: 'received', by: rmDerive().owner.id }),
  'rm-tab': (el) => {
    state.rm.riderTab = el.dataset.id;
    state.rm.pinDraft = '';
    state.rm.pinFor = null;
  },
  'rm-pin-for': (el) => {
    state.rm.pinFor = el.dataset.id;
    state.rm.pinDraft = '';
  },
  'rm-key': (el) => {
    const k = el.dataset.key;
    if (k === 'del') state.rm.pinDraft = state.rm.pinDraft.slice(0, -1);
    else if (/^\d$/.test(k) && state.rm.pinDraft.length < 4) state.rm.pinDraft += k;
  },
  'rm-confirm': () => {
    const target = pinTarget(state, rmDerive());
    if (!target || state.rm.pinDraft.length !== 4) return;
    rmEvent({ type: 'confirm', orderId: target.orderId, riderId: target.riderId, pin: state.rm.pinDraft });
    state.rm.pinDraft = '';
  },
  'rm-clear-runs': () => {
    state.rmRuns = [];
  },
  'bt-story': () => playBtStory(),
  'bt-tab': (el) => {
    state.bt.tab = el.dataset.id === AISHA ? AISHA : MEERA;
    state.bt.sheet = null;
    state.bt.qty = 1;
  },
  'bt-request': (el) => {
    if (DISHES[el.dataset.dish]) btEvent({ type: 'request', student: state.bt.tab, dish: el.dataset.dish });
  },
  'bt-qty': (el) => {
    state.bt.qty = Math.max(1, state.bt.qty + Number(el.dataset.d));
  },
  'bt-sheet': (el) => openSheet(state.bt.tab, Number(el.dataset.qty) || 1, btDerive()),
  'bt-sheet-close': () => {
    state.bt.sheet = null;
  },
  'bt-approve': () => {
    const sh = state.bt.sheet;
    if (!sh) return;
    btEvent({ type: 'reserve', student: sh.student, qty: sh.qty, slot: sh.keepsSlot ? null : sh.slot, resId: `${sh.student}-${state.bt.seq}` });
    state.bt.sheet = null;
    state.bt.qty = 1;
  },
  'bt-cancel': (el) => btEvent({ type: 'cancel', resId: el.dataset.id, student: state.bt.tab }),
  'bt-post': () => {
    const quote = { ...state.bt.quote };
    if (Object.keys(checkQuote(quote)).length) return;
    btEvent({ type: 'post', quote });
  },
  'bt-transfer': () => btEvent({ type: 'transfer' }),
  'bt-pin-for': (el) => {
    state.bt.pinFor = el.dataset.id;
    state.bt.pinDraft = '';
  },
  'bt-key': (el) => {
    const k = el.dataset.key;
    if (k === 'del') state.bt.pinDraft = state.bt.pinDraft.slice(0, -1);
    else if (/^\d$/.test(k) && state.bt.pinDraft.length < 4) state.bt.pinDraft += k;
  },
  'bt-confirm': () => {
    const bag = padBag(state, btDerive());
    if (!bag || state.bt.pinDraft.length !== 4) return;
    btEvent({ type: 'scan', bagId: bag.id, pin: state.bt.pinDraft });
    state.bt.pinDraft = '';
  },
  'bt-jump': (el) => {
    const t = Number(el.dataset.t);
    if (!Number.isFinite(t) || t <= clock.now()) return;
    clock.set(t);
    state.caption = null;
  },
  'bt-fail': () => btEvent({ type: 'failNext' }),
  'bt-replay': () => {
    const ref = btDerive().lastPaidRef;
    if (ref) btEvent({ type: 'payment', ref });
  },
  'bt-add': () => addReservation(),
  'bt-race': () => raceForLast(),
  'bt-clear-runs': () => {
    state.btRuns = [];
  },
};

const changes = {
  hostel: (el) => {
    state.hostelId = el.value;
  },
  address: (el) => {
    state.liveAddressId = el.value;
    if (state.query) return runSearch(state.query);
  },
  speed: (el) => clock.setSpeed(Number(el.value)),
  autopause: (el) => {
    state.autoPause = el.checked;
  },
  kitchen: (el) => {
    if (KITCHEN[el.value]) state.kitchen = el.value;
  },
  'gate-confirm': (el) => {
    state.gateConfirmed = el.checked;
  },
  'rm-run': (el) => {
    if (!RUNS[el.value]) return;
    state.rm.run = el.value;
    resetRm();
  },
  'rm-payment': (el) => {
    if (!PAYMENTS[el.value]) return;
    state.rm.payment = el.value;
    resetRm();
  },
  'rm-wing': (el) => {
    state.rm.wing = el.checked;
    resetRm();
  },
  'bt-run': (el) => {
    if (!BATCH_RUNS[el.value]) return;
    state.bt.run = el.value;
    resetBt();
  },
  'bt-quote': (el) => setQuoteField(el.dataset.field, el.value),
};

function handle(result) {
  tick();
  Promise.resolve(result)
    .catch((err) => showToast(err.message))
    .finally(tick);
}

document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled) return;
  const fn = actions[el.dataset.action];
  if (!fn) return;
  e.preventDefault();
  handle(fn(el));
});

document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (!el) return;
  handle(changes[el.dataset.change]?.(el));
});

document.addEventListener('input', (e) => {
  if (e.target.id !== 'q') return;
  clearTimeout(searchTimer);
  const value = e.target.value.trim();
  searchTimer = setTimeout(() => handle(runSearch(value)), isSample() ? 150 : 500);
});

document.addEventListener('keydown', (e) => {
  if (e.target.id === 'q' && e.key === 'Enter') {
    clearTimeout(searchTimer);
    handle(runSearch(e.target.value.trim()));
    return;
  }
  const typing = e.target.closest?.('input, select, textarea, button, a');
  if (e.code === 'Space' && !typing && clock.isSim) {
    e.preventDefault();
    if (clock.running) clock.pause();
    else {
      state.caption = null;
      clock.play();
    }
    tick();
  }
});

// ---- Start ------------------------------------------------------------------------------------

async function init() {
  try {
    state.campus = await campusApi.get();
  } catch (err) {
    document.querySelector('main').innerHTML = `<p class="fatal">Couldn't load the campus settings (${esc(err.message)}). Is the server running? Start it with <code>npm start</code>.</p>`;
    return;
  }
  state.hostelId = [...state.campus.hostels].sort((a, b) => b.walkMin - a.walkMin)[0].id;
  clock = new SimClock(storyStart());
  resetApp();
  const params = new URLSearchParams(location.search);
  if (params.get('mode') === 'live' || params.get('live') === 'connected') await setDataMode('live');
  else if (!restoreRmSession()) restoreBtSession();
  tick();
  setInterval(tick, 200);
}

init();
