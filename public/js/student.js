// The student's phone: a Swiggy-style ordering flow with Night Mode added.

import { esc, region, rupees, initials, plural, badgeChip } from './ui.js';
import { MIN, fmtTime, fmtMinutes, fmtHHMM, fmtRange } from './time.js';
import { afterLastEntry, classifyWindow, lastEntry, meetingPoint, ruleSentence } from './nightmode.js';

const SKELETONS = {
  home: `<div class="app-head" data-r="head"></div>
    <div class="app-search"><input id="q" type="search" autocomplete="off" placeholder="Search biryani, rolls, chai…" aria-label="Search restaurants and dishes"></div>
    <div class="chips" data-r="chips"></div>
    <div class="app-scroll" data-r="list"></div>`,
  menu: `<div class="app-head" data-r="head"></div><div class="app-scroll" data-r="body"></div><div data-r="foot"></div>`,
  cart: `<div class="app-head" data-r="head"></div><div class="app-scroll" data-r="body"></div><div data-r="foot"></div>`,
  orders: `<div class="app-head" data-r="head"></div><div class="app-scroll" data-r="body"></div>`,
  tracking: `<div class="app-head" data-r="head"></div><div class="app-scroll" data-r="body"></div><div data-r="overlay"></div>`,
  done: `<div class="app-scroll" data-r="body"></div><div data-r="foot"></div>`,
};

const CHIPS = ['Biryani', 'Rolls', 'Pizza', 'Paratha', 'Chai'];

const roundMin = (ts) => Math.round(ts / MIN) * MIN;

/**
 * When the rider would reach the campus gate if the student ordered now:
 * the range from the restaurant's delivery time, a typical time, and whether
 * that means door delivery, gate pickup or 'maybe'.
 */
export function arrivalWindow(restaurant, now, campus) {
  if (!restaurant?.eta) return null;
  const toGate = campus.riderGateToHostelMin;
  const gateAt = (m) => now + Math.max(1, m - toGate) * MIN;
  const start = gateAt(restaurant.eta.min);
  const end = gateAt(restaurant.eta.max);
  const typical = roundMin(gateAt(restaurant.etaTypical ?? (restaurant.eta.min + restaurant.eta.max) / 2));
  return { start, end, typical, doorBy: roundMin(end) + toGate * MIN, kind: classifyWindow(start, end, campus) };
}

const gateRange = (w) => fmtRange(roundMin(w.start), roundMin(w.end));

/** Night Mode details only matter close to the last entry time and while riders stay at the gate. */
export function nightRelevant(now, campus) {
  return afterLastEntry(now, campus) || afterLastEntry(now + 60 * MIN, campus);
}

// "Hostel delivery" only helps while the last entry time is still ahead.
function hostelFilterAvailable(state, now, campus) {
  return state.nightMode && nightRelevant(now, campus) && !afterLastEntry(now, campus);
}

export function renderStudent(screenEl, ctx) {
  const screen = ctx.state.screen;
  if (screenEl.dataset.screen !== screen) {
    screenEl.innerHTML = SKELETONS[screen];
    screenEl.dataset.screen = screen;
    if (screen === 'home') screenEl.querySelector('#q').value = ctx.state.query;
  }
  const part = (name) => screenEl.querySelector(`[data-r="${name}"]`);

  switch (screen) {
    case 'home':
      region(part('head'), homeHead(ctx));
      region(part('chips'), homeChips(ctx));
      region(part('list'), homeList(ctx));
      break;
    case 'menu':
      region(part('head'), backHead('home', ctx.state.restaurant?.name ?? 'Menu'));
      region(part('body'), menuBody(ctx));
      region(part('foot'), cartBar(ctx));
      break;
    case 'cart':
      region(part('head'), backHead('menu', 'Checkout'));
      region(part('body'), cartBody(ctx));
      region(part('foot'), cartFoot(ctx));
      break;
    case 'orders':
      region(part('head'), backHead(ctx.state.cart.length ? 'cart' : 'home', 'Your Swiggy orders'));
      region(part('body'), ordersBody(ctx));
      break;
    case 'tracking':
      region(part('head'), trackingHead(ctx));
      region(part('body'), trackingBody(ctx));
      region(part('overlay'), callOverlay(ctx));
      break;
    case 'done':
      region(part('body'), doneBody(ctx));
      region(part('foot'), `<div class="app-foot"><button class="btn btn-primary wide" data-action="new-order">Start a new order</button></div>`);
      break;
  }
  region(screenEl.parentElement.querySelector('.toast-layer'), toast(ctx));
}

function toast({ state }) {
  return state.toast ? `<div class="toast" role="status">${esc(state.toast.text)}</div>` : '';
}

function backHead(target, title) {
  return `<div class="head-row"><button class="icon-btn" data-action="back" data-to="${target}" aria-label="Back">‹</button><div class="head-title">${esc(title)}</div></div>`;
}

// ---- Home --------------------------------------------------------------------

function homeHead(ctx) {
  const { state, campus, now } = ctx;
  const hostels = campus.hostels
    .map((h) => `<option value="${esc(h.id)}" ${h.id === state.hostelId ? 'selected' : ''}>${esc(h.name)}</option>`)
    .join('');
  const addresses =
    state.dataMode === 'live' && state.liveAddresses.length
      ? `<label class="mini-field">Swiggy address <select data-change="address">${state.liveAddresses
          .map((a) => `<option value="${esc(a.id)}" ${a.id === state.liveAddressId ? 'selected' : ''}>${esc(a.label)}</option>`)
          .join('')}</select></label>`
      : '';
  const track =
    state.dataMode === 'live' && state.liveStatus.state === 'connected'
      ? `<button class="link-btn track-link" data-action="open-orders">Already ordered in the Swiggy app? Track it here</button>`
      : '';
  let banner = '';
  if (state.nightMode && nightRelevant(now, campus)) {
    const on = afterLastEntry(now, campus);
    banner = `<div class="night-banner"><span class="moon" aria-hidden="true">☾</span><div><b>Night Mode</b> · ${
      on
        ? `Riders are handing over at ${esc(campus.gateName)} now.`
        : `After ${fmtHHMM(lastEntry(campus))}, riders hand over at ${esc(campus.gateName)}.`
    }</div></div>`;
  }
  return `<div class="deliver"><span class="deliver-label">Deliver to</span>
    <select class="deliver-select" data-change="hostel" aria-label="Your hostel">${hostels}</select></div>${addresses}${track}${banner}`;
}

function homeChips({ state, campus, now }) {
  const live = state.dataMode === 'live';
  const chip = (label, q) =>
    `<button class="chip ${state.query.toLowerCase() === q.toLowerCase() ? 'on' : ''}" data-action="chip" data-q="${esc(q)}">${esc(label)}</button>`;
  const all = live ? '' : chip('All', '');
  const hostelOnly = hostelFilterAvailable(state, now, campus)
    ? `<button class="chip chip-night ${state.onlyBeforeCutoff ? 'on' : ''}" data-action="toggle-before">Hostel delivery</button>`
    : '';
  return hostelOnly + all + CHIPS.map((c) => chip(c, c)).join('');
}

function homeList(ctx) {
  const { state, now, campus } = ctx;
  const res = state.results;
  if (state.dataMode === 'live' && state.liveStatus.state !== 'connected') {
    return `<div class="empty">Connect your Swiggy account (left panel) to search real restaurants.</div>`;
  }
  if (res.loading && !res.restaurants.length) return `<div class="empty">Searching…</div>`;
  if (res.error) return `<div class="empty error">${esc(res.error)}</div>`;

  const showTags = state.nightMode && nightRelevant(now, campus);
  const onlyHostel = state.onlyBeforeCutoff && hostelFilterAvailable(state, now, campus);
  let rows = res.restaurants.map((r) => ({ r, w: arrivalWindow(r, now, campus) }));
  if (onlyHostel) rows = rows.filter(({ r, w }) => r.isOpen && w?.kind === 'door');

  if (!rows.length) {
    if (state.dataMode === 'live' && !state.query) return `<div class="empty">Search for a dish or a restaurant.</div>`;
    if (onlyHostel) return `<div class="empty">No open places here reach campus before ${fmtHHMM(lastEntry(campus))}.</div>`;
    return `<div class="empty">No restaurants match.</div>`;
  }
  const more = res.hasMore ? `<button class="btn btn-ghost wide" data-action="more-results">Show more</button>` : '';
  const sample = state.dataMode === 'sample' ? `<p class="fineprint">Sample restaurants for the demo.</p>` : '';
  return rows.map(({ r, w }) => restaurantCard(r, showTags ? w : null, campus)).join('') + more + sample;
}

function restaurantCard(r, w, campus) {
  const thumb = r.imageUrl ? `<img src="${esc(r.imageUrl)}" alt="" loading="lazy">` : `<span>${esc(initials(r.name))}</span>`;
  const meta = [r.rating != null ? `★ ${r.rating.toFixed(1)}` : null, r.etaLabel, r.costForTwo].filter(Boolean).map(esc).join(' · ');
  let tag = '';
  if (!r.isOpen) tag = `<span class="tag tag-closed">Closed${r.nextOpenTime ? ` · opens ${esc(r.nextOpenTime)}` : ''}</span>`;
  else if (w) tag = arrivalTag(w, campus);
  const disabled = !r.isOpen || !r.id;
  return `<button class="r-card" data-action="open-restaurant" data-id="${esc(r.id ?? '')}" ${disabled ? 'disabled' : ''}>
    <div class="r-thumb">${thumb}</div>
    <div class="r-info"><div class="r-name">${esc(r.name)}</div><div class="r-meta">${meta}</div>
    <div class="r-cuisines">${esc(r.cuisines.join(', '))}</div>${r.offer ? `<div class="r-offer">${esc(r.offer)}</div>` : ''}${tag}</div></button>`;
}

function arrivalTag(w, campus) {
  if (w.kind === 'door') return `<span class="tag tag-door">To your door · by ${fmtTime(w.doorBy)}</span>`;
  if (w.kind === 'gate') return `<span class="tag tag-gate">Pickup at ${esc(campus.gateName)}</span>`;
  return `<span class="tag tag-maybe">May need pickup at ${esc(campus.gateName)}</span>`;
}

// ---- Menu ----------------------------------------------------------------------

function cartQty(state, itemId) {
  if (state.cartRestaurant?.id !== state.restaurant?.id) return 0;
  return state.cart.find((l) => l.id === itemId)?.qty ?? 0;
}

function menuBody(ctx) {
  const { state, now, campus } = ctx;
  const r = state.restaurant;
  const m = state.menu;
  const meta = [r.rating != null ? `★ ${r.rating.toFixed(1)}` : null, r.etaLabel, r.costForTwo].filter(Boolean).map(esc).join(' · ');
  const w = arrivalWindow(r, now, campus);
  const note =
    state.nightMode && w && w.kind !== 'door' && nightRelevant(now, campus)
      ? `<div class="inline-note">☾ Ordered now, the rider reaches ${esc(campus.gateName)} around ${fmtTime(w.typical)} (${gateRange(w)}). After ${fmtHHMM(lastEntry(campus))}, pickup is at the gate.</div>`
      : '';
  let items = '';
  if (m.loading && !m.sections.length) items = `<div class="empty">Loading menu…</div>`;
  else if (m.error) items = `<div class="empty error">${esc(m.error)}</div>`;
  else if (!m.sections.length) items = `<div class="empty">No dishes to show.</div>`;
  else {
    items = m.sections
      .map((s) => `<h3 class="menu-cat">${esc(s.title)}</h3>${s.items.map((i) => menuItem(i, cartQty(state, i.id))).join('')}`)
      .join('');
    if (m.hasMore) items += `<button class="btn btn-ghost wide" data-action="more-menu">Show more dishes</button>`;
  }
  return `<div class="menu-top"><h2>${esc(r.name)}</h2><p>${meta}</p>${r.offer ? `<p class="r-offer">${esc(r.offer)}</p>` : ''}${note}</div>${items}`;
}

function menuItem(i, qty) {
  const canAdd = i.inStock && i.price != null && i.id;
  const action = qty
    ? stepper(i.id, qty)
    : `<button class="add" data-action="add" data-id="${esc(i.id ?? '')}" ${canAdd ? '' : 'disabled'}>${i.inStock ? 'ADD' : 'SOLD OUT'}</button>`;
  return `<div class="m-item"><div class="m-info">
      <div><span class="veg ${i.isVeg ? 'is-veg' : 'non-veg'}" title="${i.isVeg ? 'Veg' : 'Non-veg'}"></span>${i.isBestseller ? '<span class="best">Bestseller</span>' : ''}</div>
      <div class="m-name">${esc(i.name)}</div><div class="m-price">${rupees(i.price)}</div>
      ${i.description ? `<div class="m-desc">${esc(i.description)}</div>` : ''}</div>
    <div class="m-act">${action}</div></div>`;
}

function stepper(id, qty) {
  return `<div class="stepper"><button data-action="dec" data-id="${esc(id)}" aria-label="Remove one">−</button><span>${qty}</span><button data-action="inc" data-id="${esc(id)}" aria-label="Add one">+</button></div>`;
}

function cartBar({ state }) {
  if (!state.cart.length) return '';
  const count = state.cart.reduce((n, l) => n + l.qty, 0);
  const total = state.cart.reduce((n, l) => n + l.price * l.qty, 0);
  return `<div class="app-foot"><button class="cartbar" data-action="open-cart"><span>${plural(count, 'item')} · ${rupees(total)}</span><span>View cart ›</span></button></div>`;
}

// ---- Checkout ----------------------------------------------------------------------

/** The arrival window when checkout must warn about gate pickup, otherwise null. */
export function checkoutWarning(state, now, campus) {
  const w = arrivalWindow(state.cartRestaurant, now, campus);
  return state.nightMode && w && w.kind !== 'door' ? w : null;
}

function cartBody(ctx) {
  const { state, now, campus, hostel } = ctx;
  if (!state.cart.length) return `<div class="empty">Your cart is empty.</div>`;
  const r = state.cartRestaurant;
  const total = state.cart.reduce((n, l) => n + l.price * l.qty, 0);
  const w = arrivalWindow(r, now, campus);
  const lines = state.cart
    .map(
      (l) => `<div class="c-line"><span class="veg ${l.isVeg ? 'is-veg' : 'non-veg'}"></span><span class="c-name">${esc(l.name)}</span>
      ${stepper(l.id, l.qty)}<span class="c-price">${rupees(l.price * l.qty)}</span></div>`,
    )
    .join('');
  const toDoor = campus.riderGateToHostelMin * MIN;
  const arrival = w ? `Estimated arrival ${fmtRange(roundMin(w.start) + toDoor, w.doorBy)}` : 'Arrival time not available';
  return `<div class="card"><div class="card-kicker">${esc(r.name)}</div>${lines}</div>
    <div class="card"><div class="card-title">Delivering to ${esc(hostel.name)}</div><div class="muted">${arrival}</div></div>
    ${nightCard(ctx, w)}
    <div class="card bill"><div class="bill-row"><span>Item total</span><b>${rupees(total)}</b></div>
      <div class="muted small">Delivery fee and taxes are added at payment in the Swiggy app.</div></div>`;
}

function nightCard({ state, campus, hostel, now }, w) {
  if (!state.nightMode || !w || w.kind === 'door') return '';
  const gate = campus.gateName;
  const last = fmtHHMM(lastEntry(campus));
  const title = w.kind === 'gate' ? `Pickup at ${gate} tonight` : `Your rider may not be able to come in`;
  const faster = state.results.restaurants.filter((r) => r.isOpen && arrivalWindow(r, now, campus)?.kind === 'door').length;
  const alt = faster
    ? `<button class="link-btn" data-action="show-before">See ${plural(faster, 'place')} that ${faster === 1 ? 'reaches' : 'reach'} campus before ${last}</button>`
    : '';
  const confirmed = state.gateConfirmed
    ? `<div class="locked-note">Pickup locked at ${esc(gate)}. It stays there even if the food is early, and we'll tell you when to leave.</div>`
    : '';
  return `<div class="card night-card"><div class="night-title"><span class="moon" aria-hidden="true">☾</span>${esc(title)}</div>
    <p>${esc(ruleSentence(campus, hostel.name))}</p>
    <dl class="facts"><dt>Rider at ${esc(gate)}</dt><dd>around ${fmtTime(w.typical)} <span class="muted">(${gateRange(w)})</span></dd>
      <dt>Your walk</dt><dd>${hostel.walkMin} min from ${esc(hostel.name)}</dd></dl>
    <div class="meet"><span class="meet-label">Meeting point</span><b>${esc(meetingPoint(campus))}</b></div>
    <label class="check"><input type="checkbox" data-change="gate-confirm" ${state.gateConfirmed ? 'checked' : ''}> Collect at ${esc(meetingPoint(campus))}</label>
    ${confirmed}${alt}</div>`;
}

function cartFoot({ state, now, campus }) {
  if (!state.cart.length) return '';
  const blocked = Boolean(checkoutWarning(state, now, campus)) && !state.gateConfirmed;
  const live = state.dataMode === 'live';
  const label = live ? 'Continue: track my Swiggy order' : 'Place order (simulated)';
  const note = live
    ? 'This prototype never places orders. Order in the Swiggy app, then pick the order here.'
    : 'Sample mode: no real order is placed.';
  return `<div class="app-foot"><button class="btn btn-primary wide" data-action="place-order" ${blocked ? 'disabled' : ''}>${label}</button>
    <p class="foot-note">${blocked ? `Confirm pickup at ${esc(campus.gateName)}, or pick a place that arrives sooner.` : note}</p></div>`;
}

// ---- Live: choose an order placed in the Swiggy app -----------------------------------

function ordersBody({ state }) {
  const a = state.activeOrders;
  let list;
  if (a.loading) list = `<div class="empty">Loading your active orders…</div>`;
  else if (a.error) list = `<div class="empty error">${esc(a.error)}</div>`;
  else if (!a.list.length) {
    list = `<div class="empty">No active orders on your Swiggy account. Place one in the Swiggy app, then refresh.</div>`;
  } else {
    list = a.list
      .map(
        (o) => `<div class="card"><div class="card-title">${esc(o.title)}</div><div class="muted">${esc(o.subtitle)}</div>
        <div class="small">${esc([o.etaText, o.status].filter(Boolean).join(' · '))}</div>
        <button class="btn btn-primary" data-action="track-order" data-id="${esc(o.orderId)}">${state.nightMode ? 'Track with Night Mode' : 'Track (Night Mode off)'}</button></div>`,
      )
      .join('');
  }
  return `<p class="muted pad">Pick the order you placed in the Swiggy app. Night Mode reads its status and ETA; it can't change the order.</p>
    ${list}<button class="btn btn-ghost wide" data-action="refresh-orders">Refresh</button>`;
}

// ---- Tracking -------------------------------------------------------------------------

function trackingHead({ state }) {
  const o = state.order;
  return `<div class="head-row"><div class="head-title">${esc(o.restaurantName)}<div class="head-sub">Order ${esc(o.id)} · ${esc(o.hostelName)}</div></div></div>`;
}

function trackingBody(ctx) {
  const { state, d } = ctx;
  const o = state.order;
  if (o.kind === 'live') return liveTrackingBody(ctx);
  const night = o.nightMode && d.gateExpected;
  return statusCard(ctx) + (night ? leaveCard(ctx) + pickupCard(ctx) : '');
}

function riderStatusText(d, campus, o) {
  switch (d.riderPhase) {
    case 'to_restaurant':
      return ['Preparing your order', 'Your rider will pick it up soon'];
    case 'to_campus':
      return ['Rider on the way', ''];
    case 'to_hostel':
      return [`Rider is entering campus`, `Delivering to ${o.hostelName}`];
    case 'at_gate':
      return o.nightMode
        ? [`Rider is at ${campus.gateName}`, `Waiting at ${campus.landmark}`]
        : ['Your delivery partner has arrived', 'They may call you'];
    default:
      return ['Collected', ''];
  }
}

/** "Rider reaches Main Gate around 10:05 PM (was 9:54 PM)", for sample and live orders. */
function gateEtaLine(d, campus) {
  if (d.gateEta == null) return `No rider ETA right now.`;
  const was = d.etaChanged && d.firstGateEta != null ? ` <span class="eta-was">(was ${fmtTime(d.firstGateEta)})</span>` : '';
  return `Rider reaches ${esc(campus.gateName)} around <b>${fmtTime(d.gateEta)}</b>${was || ' <span class="muted">(estimate)</span>'}`;
}

function statusCard({ state, d, now, campus }) {
  const o = state.order;
  const [title, sub] = riderStatusText(d, campus, o);
  let eta;
  if (o.nightMode && d.gateExpected) {
    eta = d.riderPhase === 'at_gate' ? `Arrived ${fmtTime(d.riderAtGate)}` : gateEtaLine(d, campus);
  } else {
    const door = d.gateEta + o.gateToHostelMin * MIN;
    eta = d.riderPhase === 'at_gate' ? 'Arrived' : `Arriving in ${fmtMinutes(door - now)} · ${fmtTime(door)}`;
  }
  const kitchen =
    o.nightMode && d.etaChanged && d.riderPhase !== 'at_gate' && d.kitchenWord
      ? `<div class="update-note">Updated ${fmtTime(d.etaArrivedAt)}: the kitchen ${esc(d.kitchenWord)}.</div>`
      : '';
  const pct = Math.round((d.riderProgress ?? 0) * 100);
  return `<div class="card status-card"><div class="status-title">${esc(title)}</div>${sub ? `<div class="muted">${esc(sub)}</div>` : ''}
    <div class="eta">${eta}</div><div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>${kitchen}</div>`;
}

function walkStepper(o, gate) {
  return `<div class="walk-row"><span>Your walk to ${esc(gate)}</span><div class="stepper"><button data-action="walk-dec" aria-label="Shorter walk">−</button><span>${o.walkMin} min</span><button data-action="walk-inc" aria-label="Longer walk">+</button></div></div>`;
}

/** The walking reminder, shared by sample and live orders. */
function leaveCard({ state, d, now, campus }) {
  const o = state.order;
  const gate = campus.gateName;
  const point = meetingPoint(campus);
  if (d.studentPhase === 'in_hostel') {
    if (!d.reminderOn) {
      return `<div class="card leave-card"><div class="card-title">Gate pickup</div><p>Your rider will call when they reach ${esc(gate)}.</p></div>`;
    }
    const plan = d.plan;
    if (!plan || plan.state === 'no_eta') {
      return `<div class="card leave-card"><div class="card-title">Waiting for a fresh ETA</div>
        <p>Your pickup stays at <b>${esc(point)}</b>. We'll set your leave time as soon as the rider's ETA updates.</p></div>`;
    }
    if (d.alertActive) {
      // "Passed": the leave time was already behind us when this ETA came in.
      const passed = d.promptAt != null && plan.leaveAt <= d.promptAt - MIN;
      const earlier = d.etaChanged && d.firstGateEta != null && d.gateEta < d.firstGateEta;
      const why =
        passed && earlier
          ? `<div class="update-note">Running early: your rider now reaches ${esc(gate)} around ${fmtTime(d.gateEta)}.</div>`
          : '';
      return `<div class="card leave-card alert" role="alert"><div class="alert-title">Leave now</div>${why}
        <p>It's a ${o.walkMin}-minute walk from ${esc(o.hostelName)}, so you'll reach ${esc(gate)} about <b>${fmtTime(plan.earliestAtGate)}</b>.${
          passed ? ' Your rider will see that and wait at the gate.' : ` Your rider gets there around <b>${fmtTime(d.gateEta)}</b>.`
        }</p>
        <button class="btn btn-night wide" data-action="on-my-way">I'm on my way</button></div>`;
    }
    const moved = d.etaChanged && d.firstGateEta != null ? `<div class="update-note">Moved from ${fmtTime(d.firstGateEta - o.walkMin * MIN)}: the rider's ETA changed.</div>` : '';
    return `<div class="card leave-card"><div class="card-title">Plan to leave at</div>
      <div class="leave-time">${fmtTime(plan.leaveAt)}</div>${moved}
      <p class="muted small">Rider reaches ${esc(gate)} around ${fmtTime(d.gateEta)}. We'll remind you when it's time.</p>
      ${walkStepper(o, gate)}</div>`;
  }
  if (d.studentPhase === 'walking') {
    const rider =
      d.riderPhase === 'at_gate'
        ? `Your rider is waiting at the meeting point.`
        : d.gateEta != null
          ? `Rider arrives around ${fmtTime(d.gateEta)}${d.etaChanged ? ' (revised)' : ''}.`
          : 'Waiting for a fresh rider ETA.';
    return `<div class="card leave-card on"><div class="card-title">On your way</div>
      <p>You'll reach ${esc(gate)} around <b>${fmtTime(d.studentAtGate)}</b>. ${rider}</p>
      <p class="muted small">Your rider can see you're coming.</p></div>`;
  }
  if (d.studentPhase === 'at_gate') {
    const rider =
      d.riderPhase === 'at_gate'
        ? `Your rider is here. Look for the matching badge at the meeting point.`
        : d.gateEta != null
          ? `Rider arrives around ${fmtTime(d.gateEta)}.`
          : 'Waiting for a fresh rider ETA.';
    return `<div class="card leave-card on"><div class="card-title">You're at ${esc(gate)}</div><p>${rider}</p></div>`;
  }
  return '';
}

/** The meeting point (locked once confirmed) and the gate badge. */
function pickupCard({ state, d, campus }) {
  const o = state.order;
  const lockNote = d.locked
    ? `<div class="muted small">Locked: confirmed at checkout. It won't change, even if the rider is early.</div>`
    : `<button class="btn btn-small" data-action="confirm-gate">Confirm pickup here</button>`;
  return `<div class="card meet-card"><div class="meet"><span class="meet-label">${d.locked ? 'Pickup locked' : 'Pickup point'}</span><b>${esc(meetingPoint(campus))}</b></div>
    ${lockNote}
    ${badgeChip(o.badge)}
    <div class="muted small">Your rider shows the same badge. The usual delivery check still applies.</div></div>`;
}

function callOverlay({ state, d, campus }) {
  if (state.order?.kind !== 'sample' || !d?.ringing) return '';
  const phone = `<svg viewBox="0 0 24 24" width="38" height="38" fill="currentColor"><path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25c1.1.37 2.3.57 3.6.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/></svg>`;
  return `<div class="call" role="alert"><div class="call-icon" aria-hidden="true">${phone}</div><div class="call-title">Delivery partner calling…</div>
    <div class="call-msg">“I can't come in this late. Please come to ${esc(campus.gateName)}.”</div></div>`;
}

// ---- Live tracking (field-test mode) ---------------------------------------------------------

const PICKUP_LABEL = { hostel: 'Hostel', gate: 'Gate', no_answer: 'No answer' };

function logChoice(o, field, title, options) {
  const buttons = options
    .map((v) => `<button data-action="log-set" data-field="${field}" data-value="${v}" aria-pressed="${o[field] === v}">${PICKUP_LABEL[v]}</button>`)
    .join('');
  return `<div class="log-seg"><span>${title}</span><div class="seg" role="group" aria-label="${esc(title)}">${buttons}</div></div>`;
}

function logTime(o, field, title) {
  const v = o[field];
  return `<div class="log-row"><span>${title}</span>${v ? `<b>${fmtTime(v)}</b>` : `<b class="missing">not recorded</b><button class="btn btn-small" data-action="log-now" data-field="${field}">Now</button>`}</div>`;
}

function logCalls(o, field, title) {
  return `<div class="log-row"><span>${title}</span><div class="stepper"><button data-action="calls-dec" data-field="${field}" aria-label="One fewer">−</button><span>${o[field]}</span><button data-action="calls-inc" data-field="${field}" aria-label="One more">+</button></div></div>`;
}

/** The prompt details the reminder group saves: when, the gate ETA it used and the walk. */
export function promptSummary(o) {
  if (!o.nightMode || !o.reminder) return 'not in the reminder group';
  if (!o.notifiedAt) return 'not sent';
  return `${fmtTime(o.notifiedAt)} · gate ETA ${o.gateEtaAtPrompt ? fmtTime(o.gateEtaAtPrompt) : 'none'} · walk ${o.walkAtPrompt} min`;
}

function liveTrackingBody(ctx) {
  const { state, d, campus } = ctx;
  const o = state.order;
  const status = [o.statusText, o.etaText].filter(Boolean).map(esc).join(' · ') || 'Waiting for Swiggy…';
  const etaLine =
    d.gateEta != null && !(o.nightMode && d.gateExpected)
      ? `Arriving around ${fmtTime(d.gateEta + campus.riderGateToHostelMin * MIN)}`
      : o.nightMode && d.gateExpected
        ? gateEtaLine(d, campus)
        : 'No ETA from Swiggy yet.';
  const pct = d.riderProgress != null ? Math.round(d.riderProgress * 100) : null;
  let card = `<div class="card status-card"><div class="status-title">${status}</div><div class="eta">${etaLine}</div>
    ${pct != null ? `<div class="bar"><span style="width:${pct}%"></span></div>` : ''}
    ${o.error ? `<div class="error small">${esc(o.error)}</div>` : ''}
    ${o.delivered ? `<div class="small">Swiggy marked this order delivered.</div>` : ''}${o.cancelled ? `<div class="error small">Swiggy says this order was cancelled.</div>` : ''}
    ${o.ended ? `<div class="small">Swiggy no longer lists this order as active.</div>` : ''}</div>`;

  if (o.nightMode && d.gateExpected) card += leaveCard(ctx) + pickupCard(ctx);

  // Field-test log: the times and answers the campus pilot records.
  const group = !o.nightMode ? 'Night Mode off' : o.reminder ? 'Timed reminder' : 'Usual pickup';
  const checkout = o.warningShown == null ? 'not recorded' : o.warningShown ? 'warning shown' : 'no warning';
  card += `<div class="card"><div class="card-title">Field test log</div>
    <div class="log-row"><span>Group</span><b>${group}</b></div>
    <div class="log-row"><span>Checkout</span><b class="${o.warningShown == null ? 'missing' : ''}">${checkout}</b></div>
    ${logChoice(o, 'expectedPickup', 'Expected pickup <small class="muted">(ask right after payment)</small>', ['hostel', 'gate', 'no_answer'])}
    <div class="log-row"><span>Reminder sent</span><b class="${o.notifiedAt ? '' : 'missing'}">${esc(promptSummary(o))}</b></div>
    ${logTime(o, 'riderAtGateAt', 'Rider at the gate')}
    ${logTime(o, 'leftAt', 'Student left the hostel')}
    ${logTime(o, 'atGateAt', 'Student at the gate')}
    ${logTime(o, 'handoffAt', 'Handoff <small class="muted">(ends the log)</small>')}
    ${logChoice(o, 'actualPickup', 'Actual pickup', ['hostel', 'gate'])}
    ${logCalls(o, 'timingCalls', 'Calls about when to meet')}
    ${logCalls(o, 'findingCalls', 'Calls to find each other')}</div>`;
  return card;
}

// ---- Done ------------------------------------------------------------------------------------

function doneBody({ state, d, campus }) {
  const o = state.order;
  if (o.kind === 'live') return liveDoneBody(o, campus);
  const res = d.result;
  const door = res.where === 'door';
  const where = door
    ? `Delivered to ${esc(o.hostelName)}.`
    : `Handed over at ${esc(o.nightMode ? meetingPoint(campus) : campus.gateName)}.`;
  const surprise =
    !door && res.expected === 'hostel'
      ? `<p class="update-note">At payment you expected delivery to ${esc(o.hostelName)}.</p>`
      : '';
  const badge = !door && o.badge ? badgeChip(o.badge, { retired: true }) : '';
  const title = `${door ? 'Delivered' : 'Collected'} at ${fmtTime(d.handoffAt)}`;
  return `<div class="done"><div class="done-icon" aria-hidden="true">✓</div><h2>${title}</h2><p>${where}</p>${surprise}${badge}
    <div class="stats"><div><b>${fmtMinutes(res.riderWaitMin * MIN)}</b><span>rider waited</span></div>
    <div><b>${fmtMinutes(res.studentWaitMin * MIN)}</b><span>you waited</span></div>
    <div><b>${res.calls}</b><span>${res.calls === 1 ? 'call' : 'calls'}</span></div></div>
    <p class="muted small">Night Mode ${o.nightMode ? `on${o.reminder ? '' : ' (usual pickup)'}` : 'off'} · simulated run</p></div>`;
}

function liveDoneBody(o, campus) {
  const t = (ts) => (ts ? fmtTime(ts) : '<span class="missing">missing</span>');
  const waited = (from) => (from && o.handoffAt ? fmtMinutes(o.handoffAt - from) : '—');
  const choice = (v) => (v ? PICKUP_LABEL[v] : '<span class="missing">missing</span>');
  return `<div class="done"><div class="done-icon" aria-hidden="true">✓</div><h2>Handoff at ${t(o.handoffAt)}</h2>
    ${o.badge ? badgeChip(o.badge, { retired: true }) : ''}
    <div class="stats"><div><b>${waited(o.riderAtGateAt)}</b><span>rider waited</span></div><div><b>${waited(o.atGateAt)}</b><span>student waited</span></div><div><b>${o.timingCalls + o.findingCalls}</b><span>calls</span></div></div>
    <div class="card left">
    <div class="log-row"><span>Expected → actual pickup</span><b>${choice(o.expectedPickup)} → ${choice(o.actualPickup)}</b></div>
    <div class="log-row"><span>Reminder sent</span><b>${esc(promptSummary(o))}</b></div>
    <div class="log-row"><span>Rider at ${esc(campus.gateName)}</span><b>${t(o.riderAtGateAt)}</b></div>
    <div class="log-row"><span>Student left</span><b>${t(o.leftAt)}</b></div>
    <div class="log-row"><span>Student at ${esc(campus.gateName)}</span><b>${t(o.atGateAt)}</b></div>
    <div class="log-row"><span>Calls: timing / finding</span><b>${o.timingCalls} / ${o.findingCalls}</b></div></div>
    <button class="btn wide" data-action="copy-log">Copy as a spreadsheet row</button>
    <p class="muted small">Columns: date, order, checkout, group, hostel, expected pickup, actual pickup, walk estimate, prompt time, gate ETA at prompt, rider at gate, student left, student at gate, handoff, rider wait, student wait, timing calls, finding calls. Blank observations are copied as "missing".</p></div>`;
}
