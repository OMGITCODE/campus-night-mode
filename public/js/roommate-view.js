// Screens for the roommate pickup scenario: the collector's phone, the bag
// owner's phone, the rider app (mock) and the panel's extra cards. Everything
// is drawn from the state that deriveRoommate() works out, so all three
// phones always agree.

import { esc, region, badgeChip } from './ui.js';
import { MIN, fmtTime, fmtMinutes, fmtTimer } from './time.js';
import { badgeLabel, meetingPoint } from './nightmode.js';
import { CAP_MIN, RUNS, PAYMENTS } from './roommate.js';

const PHONE = `<div class="app-head" data-r="head"></div>
  <div class="app-scroll"><div data-r="status"></div><div data-r="pass"></div><div data-r="action"></div><div data-r="bag"></div></div>`;

function screen(el, key, html) {
  if (el.dataset.screen !== key) {
    el.innerHTML = html;
    el.dataset.screen = key;
    el.__html = undefined;
  }
  return (name) => el.querySelector(`[data-r="${name}"]`);
}

const nameOf = (sc, id) => esc(sc.people[id]?.name ?? '');
const capText = (dl) => (dl ? `${dl.fixed ? '' : 'about '}${fmtTime(dl.at)}` : `${CAP_MIN} min after the first rider`);
const minsLeft = (ms) => Math.max(0, Math.ceil(ms / MIN));

function toast(state) {
  return state.toast ? `<div class="toast" role="status">${esc(state.toast.text)}</div>` : '';
}

function head(sc, id) {
  const o = sc.orders[id];
  return `<div class="head-row"><div class="head-title">${esc(o.restaurant)}<div class="head-sub">Order ${esc(o.code)} · ${esc(sc.hostelName)} · ${nameOf(sc, id)}</div></div></div>`;
}

/** The student's own rider: ETA, arrival and who has the bag. */
function statusCard({ sc, rd, now, campus }, p) {
  const o = sc.orders[p.id];
  const bag = rd.bags[o.id];
  const gate = esc(campus.gateName);
  const tags = `<div class="rm-tags"><span class="tag ${o.prepaid ? 'tag-door' : 'tag-closed'}">${o.prepaid ? 'Prepaid' : 'Cash on delivery'}</span><span class="tag tag-gate">${gate} pickup locked</span></div>`;
  let title;
  let line;
  if (bag.holder) {
    title = bag.holder === p.id ? 'Collected' : `Collected by ${nameOf(sc, bag.holder)}`;
    line = `Handed over at ${gate}, ${fmtTime(bag.handedAt)}`;
  } else if (now >= o.arriveAt) {
    title = `Rider at ${gate}`;
    line = `Arrived ${fmtTime(o.arriveAt)}`;
  } else {
    title = `Rider heading to ${gate}`;
    line =
      p.eta != null
        ? `Reaches the gate around <b>${fmtTime(p.eta)}</b>${p.etaChanged ? ` <span class="eta-was">(was ${fmtTime(p.firstEta)})</span>` : ''}`
        : 'No rider ETA right now.';
  }
  const update =
    p.etaChanged && !bag.holder && now < o.arriveAt
      ? `<div class="update-note">Updated ${fmtTime(p.etaSince)}: the rider is running late.</div>`
      : '';
  return `<div class="card status-card"><div class="status-title">${title}</div><div class="eta">${line}</div>${update}${tags}</div>`;
}

/** The bag card: badge, the student's own delivery PIN and who holds the bag. */
function bagCard({ sc, rd, campus }, id, { title = 'Your bag' } = {}) {
  const o = sc.orders[id];
  const bag = rd.bags[o.id];
  const note = bag.holder
    ? `<div class="locked-note">${bag.holder === id ? 'Collected' : `Collected by ${nameOf(sc, bag.holder)}`} at ${fmtTime(bag.handedAt)}${bag.receivedAt ? ` · received at ${esc(sc.hostelName)} ${fmtTime(bag.receivedAt)}` : ''}</div>`
    : '';
  return `<div class="card meet-card"><div class="meet"><span class="meet-label">${title}</span><b>${esc(meetingPoint(campus))}</b></div>
    ${badgeChip(o.badge, { retired: Boolean(bag.holder) })}
    <div class="muted small">Your delivery PIN <b class="pin-inline">${esc(o.pin)}</b>. Your rider shows the same badge.</div>${note}</div>`;
}

/** Plan to leave at / Leave now / Waiting for a fresh ETA, for whoever is still in the hostel. */
function reminderCard({ sc, campus }, p, button) {
  const gate = esc(campus.gateName);
  const plan = p.plan;
  if (!plan || plan.state === 'no_eta') {
    return `<div class="card leave-card"><div class="card-title">Waiting for a fresh ETA</div>
      <p>Your pickup stays at <b>${esc(meetingPoint(campus))}</b>. We'll set your leave time as soon as the rider's ETA updates.</p>${button}</div>`;
  }
  if (p.alertActive) {
    return `<div class="card leave-card alert" role="alert"><div class="alert-title">Leave now</div>
      <p>It's a ${sc.walkMin}-minute walk from ${esc(sc.hostelName)}, so you'll reach ${gate} about <b>${fmtTime(plan.earliestAtGate)}</b>. Your rider gets there around <b>${fmtTime(p.eta)}</b>.</p>${button}</div>`;
  }
  return `<div class="card leave-card"><div class="card-title">Plan to leave at</div>
    <div class="leave-time">${fmtTime(plan.leaveAt)}</div>
    <p class="muted small">Rider reaches ${gate} around ${fmtTime(p.eta)}. We'll remind you when it's time.</p>${button}</div>`;
}

function walkingCard({ sc, campus, now }, p, extra = '') {
  const gate = esc(campus.gateName);
  if (p.phase === 'walking') {
    return `<div class="card leave-card on"><div class="card-title">On your way</div>
      <p>You'll reach ${gate} around <b>${fmtTime(p.atGateAt)}</b>.</p>
      <div class="bar small"><span style="width:${Math.round((p.walkProgress ?? 0) * 100)}%"></span></div>${extra}</div>`;
  }
  if (p.phase === 'walking_back') {
    return `<div class="card leave-card on"><div class="card-title">On the way to ${esc(sc.hostelName)}</div>
      <p>About ${minsLeft(p.homeAt - now)} min to go.</p>
      <div class="bar small"><span style="width:${Math.round((p.walkProgress ?? 0) * 100)}%"></span></div>${extra}</div>`;
  }
  if (p.phase === 'home') {
    return `<div class="card leave-card on"><div class="card-title">Back at ${esc(sc.hostelName)}</div><p>Arrived ${fmtTime(p.homeAt)}.</p>${extra}</div>`;
  }
  return '';
}

// ---- Collector (Rohan) --------------------------------------------------------------------

/** The students the collector can invite right now, and the one selected. */
export function pickedCandidate(state, rd) {
  const ok = rd.candidates.filter((c) => c.ok);
  return ok.find((c) => c.personId === state.rm.pick) ?? ok[0] ?? null;
}

function offerChoices(ctx, action) {
  const { sc, rd, state, campus } = ctx;
  const ok = rd.candidates.filter((c) => c.ok);
  if (!ok.length) {
    const why = !sc.orders[sc.collectorId].prepaid
      ? 'Cash on delivery orders can’t be part of a shared pickup.'
      : `No ${sc.wing ? 'roommate or verified wing member' : 'roommate'} has a prepaid bag due at ${esc(campus.gateName)} within ${CAP_MIN} minutes of yours.`;
    return `<p class="muted small">${why}</p>`;
  }
  const pick = pickedCandidate(state, rd);
  const list = ok
    .map(
      (c) => `<button class="rm-pick" data-action="rm-pick" data-id="${esc(c.personId)}" aria-pressed="${c === pick}">
        <b>${esc(c.name)}</b><span>${c.roommate ? 'Roommate' : `Wing ${esc(c.wing)} · verified`} · bag due ~${fmtTime(c.eta)}</span></button>`,
    )
    .join('');
  return `<div class="rm-picks">${list}</div>
    <dl class="facts"><dt>Gate</dt><dd>${esc(meetingPoint(campus))}</dd><dt>Cap</dt><dd>by ${capText(rd.deadline)}, ${CAP_MIN} min after your rider</dd><dt>Bring to</dt><dd>${esc(sc.hostelName)}</dd></dl>
    <button class="btn btn-primary wide" data-action="${action}" ${action === 'rm-go' ? 'data-offer="1"' : ''}>Offer to pick up ${esc(pick.name)}'s bag</button>
    <p class="muted small">${esc(pick.name)} has to approve this order. One extra bag only.</p>`;
}

const backWhen = (d) => (d.bags[d.A.id].holder ? 'You can head back now.' : 'Head back as soon as you have your own bag.');

const ENDED_FOR_COLLECTOR = {
  late: (o, d) => `Pickup off: ${o}'s bag is now due ${fmtTime(d.owner.eta)}, after the ${fmtTime(d.pair.capAt)} cap. ${backWhen(d)}`,
  expired: (o, d) => `The pass expired at ${fmtTime(d.pair.end.at)}. ${o}'s bag stays at the gate for ${o}. ${backWhen(d)}`,
  declined: (o) => `${o} will collect this one.`,
  withdrawn: (o) => `${o} withdrew the approval. The PIN no longer works.`,
  cancelled: () => `You cancelled the offer. The PIN no longer works.`,
  owner_collected: (o) => `${o} collected the bag.`,
  not_eligible: () => `The offer no longer fits the ${CAP_MIN}-minute cap.`,
};

function collectorPass(ctx) {
  const { sc, rd, campus } = ctx;
  const p = rd.pair;
  if (!p) return '';
  const o = nameOf(sc, p.owner);
  const B = sc.orders[p.orderId];
  if (p.stage === 'offered') {
    return `<div class="card pair-card"><div class="card-kicker">One more bag</div><div class="card-title">Waiting for ${o} to approve</div>
      <p class="small">Pick up at ${esc(campus.gateName)} by ${capText(rd.deadline)}. ${o}'s bag is due around ${fmtTime(rd.owner.eta)}.</p>
      <button class="btn btn-small" data-action="rm-cancel">Cancel offer</button></div>`;
  }
  if (p.stage === 'approved') {
    return `<div class="card pair-card on"><div class="card-kicker">${o} approved · this order only</div><div class="card-title">Pick up ${o}'s bag</div>
      ${badgeChip(B.badge)}
      <div class="pass-pin"><span>Pass PIN</span><b>${esc(p.pin)}</b><small>Single use. Show it to ${o}'s rider.</small></div>
      <dl class="facts"><dt>Bag due</dt><dd>${rd.owner.eta != null ? `~${fmtTime(rd.owner.eta)}` : 'no ETA right now'}</dd><dt>Cap</dt><dd>by ${capText(rd.deadline)}</dd></dl>
      ${rd.deadline?.fixed ? '' : '<p class="muted small">The cap is fixed when your rider reaches the gate.</p>'}
      <button class="btn btn-small btn-ghost" data-action="rm-cancel">Cancel offer</button></div>`;
  }
  if (p.stage === 'redeemed') {
    const msg = p.receivedAt
      ? `${o} received the bag at ${fmtTime(p.receivedAt)}.`
      : rd.collector.walkbackAt != null
        ? `Take it to ${esc(sc.hostelName)}. ${o} confirms when it arrives.`
        : rd.bags[rd.A.id].holder
          ? ''
          : 'Your own bag is still to come.';
    return `<div class="card pair-card ${p.receivedAt ? 'done' : 'on'}"><div class="card-kicker">${p.receivedAt ? 'Shared pickup complete' : 'Second bag collected'}</div>
      <div class="card-title">${p.receivedAt ? `✓ ${o} has the bag` : `You have ${o}'s bag`}</div>${badgeChip(B.badge, { retired: true })}
      <p class="small">Handed over at ${fmtTime(p.redeemedAt)}. ${msg}</p></div>`;
  }
  const text = ENDED_FOR_COLLECTOR[p.end.reason]?.(o, { ...rd, pair: { ...p, capAt: p.end.capAt ?? rd.deadline?.at } });
  return text ? `<div class="card pair-card off"><div class="card-kicker">One more bag</div><p class="small">${text}</p></div>` : '';
}

function collectorAction(ctx) {
  const { sc, rd, state, campus, now } = ctx;
  const c = rd.collector;
  const A = sc.orders[sc.collectorId];
  const gate = esc(campus.gateName);
  const active = rd.pair && (rd.pair.stage === 'offered' || rd.pair.stage === 'approved');
  const canOffer = !active && rd.candidates.some((x) => x.ok);
  const lateOffer = canOffer
    ? `<div class="divider"></div><div class="card-kicker">Offer to pick up one more bag</div>${offerChoices(ctx, 'rm-offer')}`
    : '';

  if (c.phase === 'in_hostel') {
    if (state.rm.sheet) {
      return `<div class="card offer-card"><div class="card-title">Heading to ${gate}</div>
        <button class="btn btn-night wide" data-action="rm-go" data-offer="0">Just my bag</button>
        <div class="divider"></div><div class="card-kicker">Or offer to pick up one more bag</div>${offerChoices(ctx, 'rm-go')}
        <button class="link-btn" data-action="rm-sheet" data-open="0">Not yet</button></div>`;
    }
    const button = `<button class="btn ${c.alertActive ? 'btn-night' : 'btn-ghost'} wide" data-action="rm-sheet" data-open="1">I'm heading to the gate</button>`;
    return reminderCard(ctx, c, button);
  }
  if (c.phase === 'at_gate') {
    const own = rd.bags[A.id].holder === A.owner;
    const pass = rd.pair?.stage === 'approved';
    let body;
    let buttons = '';
    if (!own) {
      body = now >= A.arriveAt ? 'Your rider is here. Match the badge and show your delivery PIN.' : `Your rider arrives around ${fmtTime(c.eta)}.`;
    } else if (pass) {
      const o = nameOf(sc, rd.pair.owner);
      body =
        now >= sc.orders[rd.pair.orderId].arriveAt
          ? `You have your bag. ${o}'s bag is here too: show the pass PIN to the rider.`
          : `You have your bag. Waiting for ${o}'s bag, due ~${fmtTime(rd.owner.eta)} (cap ${capText(rd.deadline)}).`;
      buttons = `<button class="btn btn-ghost wide" data-action="rm-walkback">Head back without ${nameOf(sc, rd.pair.owner)}'s bag</button>`;
    } else {
      body = rd.pair?.stage === 'redeemed' ? 'You have both bags.' : 'You have your bag.';
      buttons = `<button class="btn btn-night wide" data-action="rm-walkback">Head back to ${esc(sc.hostelName)}${rd.pair?.stage === 'offered' ? ' (cancels the offer)' : ''}</button>`;
    }
    return `<div class="card leave-card on"><div class="card-title">You're at ${gate}</div><p>${body}</p>${buttons}${own ? '' : lateOffer}</div>`;
  }
  return walkingCard(ctx, c, c.phase === 'walking' ? lateOffer : '');
}

export function renderCollector(el, ctx) {
  const { sc, rd, state } = ctx;
  const part = screen(el, 'rm-collector', PHONE);
  region(part('head'), head(sc, sc.collectorId));
  region(part('status'), statusCard(ctx, rd.collector));
  region(part('pass'), collectorPass(ctx));
  region(part('action'), collectorAction(ctx));
  region(part('bag'), bagCard(ctx, sc.collectorId));
  region(el.parentElement.querySelector('.toast-layer'), toast(state));
}

// ---- Bag owner (Kabir) ------------------------------------------------------------------------

const ENDED_FOR_OWNER = {
  late: (c, d) => `${c} can't wait for your bag: it's now due ${fmtTime(d.owner.eta)}, after the ${fmtTime(d.capAt)} cap. The pickup is back with you.`,
  expired: (c, d) => `The pass expired at ${fmtTime(d.pair.end.at)}. Your bag stays at the gate for you.`,
  declined: () => `You chose to collect this one yourself.`,
  withdrawn: () => `You withdrew the approval. The PIN no longer works.`,
  cancelled: (c) => `${c} cancelled the offer. Collect your bag yourself.`,
  not_eligible: () => `The offer no longer fits the ${CAP_MIN}-minute cap.`,
};

function ownerPass(ctx) {
  const { sc, rd, campus, now } = ctx;
  const p = rd.pair;
  if (!p) return '';
  const c = nameOf(sc, p.collector);
  const gate = esc(campus.gateName);
  if (p.stage === 'offered') {
    const proj = rd.projected;
    return `<div class="card invite-card" role="alert"><div class="card-kicker">Shared pickup request</div>
      <div class="card-title">${c} offers to bring your bag back</div>
      <dl class="facts"><dt>Gate</dt><dd>${esc(meetingPoint(campus))}</dd>
      <dt>${c}'s rider</dt><dd>~${fmtTime(rd.collector.eta)}</dd><dt>Your rider</dt><dd>~${fmtTime(rd.owner.eta)}</dd>
      ${proj ? `<dt>Handoff at the gate</dt><dd>~${fmtTime(proj.gateAt)} (by ${capText(rd.deadline)})</dd><dt>At ${esc(sc.hostelName)}</dt><dd>~${fmtTime(proj.hostelAt)}</dd>` : ''}</dl>
      <button class="btn btn-night wide" data-action="rm-approve">Approve for this order</button>
      <button class="btn btn-ghost wide" data-action="rm-decline">Collect myself</button>
      <p class="muted small">Only for this order. You can withdraw until the bag is handed over.</p></div>`;
  }
  if (p.stage === 'approved') {
    return `<div class="card pair-card on"><div class="card-kicker">Approved for this order</div><div class="card-title">${c} is collecting your bag</div>
      <p class="small">${c} shows a single-use PIN to your rider at ${gate}, by ${capText(rd.deadline)}. Your walking reminder is on hold.</p>
      <button class="btn btn-ghost wide" data-action="rm-withdraw">Withdraw and collect myself</button></div>`;
  }
  if (p.stage === 'redeemed') {
    const collected = `Collected at ${gate} by ${c} · ${fmtTime(p.redeemedAt)}`;
    if (p.receivedAt) {
      return `<div class="card pair-card done"><div class="card-kicker">Shared pickup complete</div><div class="card-title">✓ Received at ${esc(sc.hostelName)}</div>
        <p class="small">${collected}. You confirmed at ${fmtTime(p.receivedAt)}.</p></div>`;
    }
    const back = rd.collector.walkbackAt != null;
    const left = rd.collector.homeAt - now;
    return `<div class="card pair-card on"><div class="card-kicker">${collected}</div>
      <div class="card-title">${back ? `On the way to ${esc(sc.hostelName)} · ${left > 0 ? `about ${minsLeft(left)} min` : 'arriving now'}` : `${c} has your bag`}</div>
      ${back ? `<div class="bar small"><span style="width:${Math.round((rd.collector.walkProgress ?? 1) * 100)}%"></span></div>` : `<p class="small">${c} heads back soon.</p>`}
      ${back ? `<button class="btn btn-night wide" data-action="rm-received">Received at hostel</button><p class="muted small">Only you can confirm this.</p>` : ''}</div>`;
  }
  const fn = ENDED_FOR_OWNER[p.end.reason];
  return fn ? `<div class="card pair-card off"><div class="card-kicker">Shared pickup</div><p class="small">${fn(c, { ...rd, capAt: rd.deadline?.at })}</p></div>` : '';
}

function ownerAction(ctx) {
  const { sc, rd } = ctx;
  const p = rd.owner;
  const bag = rd.bags[p.orderId];
  if (bag.holder || p.held) return '';
  if (p.phase === 'in_hostel') {
    return reminderCard(ctx, p, `<button class="btn ${p.alertActive ? 'btn-night' : 'btn-ghost'} wide" data-action="rm-leave" data-who="${esc(p.id)}">I'm on my way</button>`);
  }
  if (p.phase === 'at_gate') {
    const o = sc.orders[p.id];
    const here = ctx.now >= o.arriveAt;
    return `<div class="card leave-card on"><div class="card-title">You're at ${esc(ctx.campus.gateName)}</div>
      <p>${here ? 'Your rider is here. Match the badge and show your delivery PIN.' : `Your rider arrives around ${fmtTime(p.eta)}.`}</p></div>`;
  }
  return walkingCard(ctx, p);
}

export function renderOwner(el, ctx) {
  const { sc, rd } = ctx;
  const part = screen(el, 'rm-owner', PHONE);
  region(part('head'), head(sc, rd.owner.id));
  region(part('status'), statusCard(ctx, rd.owner));
  region(part('pass'), ownerPass(ctx));
  region(part('action'), ownerAction(ctx));
  region(part('bag'), bagCard(ctx, rd.owner.id));
}

// ---- Riders (mock) --------------------------------------------------------------------------

// The PIN pad comes right after the status, so it's on screen as soon as the rider reaches the gate.
const RIDER_SCREEN = `<div class="rider-badge">Rider app · mock</div><div data-r="tabs"></div><div data-r="order"></div>
  <div data-r="timer"></div><div data-r="pad"></div><div data-r="boxes"></div>`;

/** The rider shown: the one the user picked, else whoever has a bag to hand over next. */
export function selectedRider(state, rd) {
  const picked = rd.riders.find((r) => r.id === state.rm.riderTab);
  if (picked) return picked;
  const pending = (r) => r.orderIds.some((id) => !rd.bags[id].holder);
  return (
    rd.riders.find((r) => r.phase === 'at_gate' && pending(r)) ??
    [...rd.riders].filter((r) => r.phase === 'to_gate').sort((a, b) => a.arriveAt - b.arriveAt)[0] ??
    rd.riders.at(-1)
  );
}

/** Which bag the keypad is for: the chosen one if it's still pending, else the rider's first pending bag. */
export function pinTarget(state, rd) {
  const r = selectedRider(state, rd);
  if (!r || r.phase !== 'at_gate') return null;
  const pending = r.orderIds.filter((id) => !rd.bags[id].holder);
  const orderId = pending.includes(state.rm.pinFor) ? state.rm.pinFor : pending[0];
  return orderId ? { rider: r, orderId, riderId: r.id } : null;
}

/** Who the rider hands this bag to: the approved collector while a pass is active, else the owner. */
function handTo(sc, rd, orderId) {
  const p = rd.pair;
  if (p && p.orderId === orderId && p.stage === 'approved') return { id: p.collector, approved: true };
  return { id: sc.orders[orderId].owner, approved: false };
}

function personLine(sc, rd, id, now) {
  const p = id === rd.collector.id ? rd.collector : rd.owner.id === id ? rd.owner : null;
  if (!p) return '';
  switch (p.phase) {
    case 'walking': {
      const gap = p.atGateAt > now ? ` · reaches the gate ~${fmtTime(p.atGateAt)}` : '';
      return `On the way${gap}`;
    }
    case 'at_gate':
      return 'At the gate · match the badge';
    case 'in_hostel':
      if (p.held) return `${nameOf(sc, rd.pair.collector)} is collecting`;
      if (p.alertActive) return `Told to leave at ${fmtTime(p.promptAt ?? now)} · not on the way yet`;
      if (p.plan?.state === 'wait') return `Will be reminded at ${fmtTime(p.plan.leaveAt)}`;
      return 'Waiting for a fresh ETA before reminding';
    default:
      return '';
  }
}

function bagRow(ctx, r, orderId, { many }) {
  const { sc, rd, now } = ctx;
  const o = sc.orders[orderId];
  const bag = rd.bags[orderId];
  const to = handTo(sc, rd, orderId);
  const who = to.approved
    ? `<div class="r-collector">Approved collector · ${nameOf(sc, to.id)}</div><div class="small muted">For ${nameOf(sc, o.owner)}'s order · pass PIN</div>`
    : `<div><span class="muted small">Customer</span> ${nameOf(sc, o.owner)}</div>`;
  const status = bag.holder
    ? `<div class="r-handed">Handed to ${nameOf(sc, bag.holder)}${bag.via === 'pass' ? ' (approved collector)' : ''} · ${fmtTime(bag.handedAt)}</div>`
    : `${who}<div class="small">${personLine(sc, rd, to.id, now)}</div>`;
  const choose =
    many && !bag.holder && r.phase === 'at_gate'
      ? `<button class="btn btn-small r-enter" data-action="rm-pin-for" data-id="${esc(orderId)}">Enter PIN</button>`
      : '';
  return `<div class="r-bag ${bag.holder ? 'done' : ''}"><div class="r-bag-head"><b>${nameOf(sc, o.owner)}'s bag</b><span class="muted small">${esc(o.code)}</span></div>
    ${badgeChip(o.badge, { retired: Boolean(bag.holder) })}${status}${choose}</div>`;
}

const ATTEMPT_TEXT = {
  wrong_pin: () => 'Wrong PIN. Keep the bag.',
  expired: (sc, o) => `This pass has expired. Hand the bag only to ${nameOf(sc, o.owner)}.`,
  revoked: (sc, o) => `This pass was cancelled. Hand the bag only to ${nameOf(sc, o.owner)}.`,
  already: (sc, o, a) => `Already handed to ${nameOf(sc, a.holder)} at ${fmtTime(a.at)}.`,
  not_here: (sc, o, a) => `${nameOf(sc, a.who)} isn't at the gate yet.`,
  rider_not_here: () => "You're not at the gate yet.",
  wrong_rider: () => "This bag isn't assigned to you.",
};

function pad(ctx, target) {
  const { sc, rd, state } = ctx;
  if (!target) return '';
  const o = sc.orders[target.orderId];
  const to = handTo(sc, rd, target.orderId);
  const draft = state.rm.pinDraft;
  const shown = [0, 1, 2, 3].map((i) => `<span>${esc(draft[i] ?? '')}</span>`).join('');
  const keys = '1234567890'
    .split('')
    .map((k) => `<button data-action="rm-key" data-key="${k}">${k}</button>`)
    .join('');
  const last = rd.lastAttempt(target.orderId);
  const recent = last && !last.ok && last.t >= rd.now - 2 * MIN ? ATTEMPT_TEXT[last.reason]?.(sc, o, last) : '';
  return `<div class="r-box pin-box"><div class="r-box-title">Enter the PIN ${esc(sc.people[to.id].name)} shows</div>
    <div class="small">${nameOf(sc, o.owner)}'s bag · ${esc(badgeLabel(o.badge))}${to.approved ? ' · approved collector' : ''}</div>
    <div class="pin-show" aria-label="PIN entered">${shown}</div>
    <div class="keypad">${keys}<button data-action="rm-key" data-key="del" aria-label="Delete">⌫</button>
    <button class="ok" data-action="rm-confirm" ${draft.length === 4 ? '' : 'disabled'}>OK</button></div>
    ${recent ? `<div class="r-result bad" role="status">${recent}</div>` : ''}</div>`;
}

export function renderRiders(el, ctx) {
  const { sc, rd, state, now, campus } = ctx;
  const part = screen(el, 'rm-riders', RIDER_SCREEN);
  const r = selectedRider(state, rd);
  const gate = esc(campus.gateName);

  const tabs =
    rd.riders.length > 1
      ? `<div class="r-tabs" role="group" aria-label="Rider">${rd.riders
          .map(
            (x) => `<button data-action="rm-tab" data-id="${esc(x.id)}" aria-pressed="${x === r}">Rider ${x.number}<small>${x.orderIds.map((id) => nameOf(sc, sc.orders[id].owner)).join(' + ')}</small></button>`,
          )
          .join('')}</div>`
      : '';
  region(part('tabs'), tabs);

  const orders = r.orderIds.map((id) => sc.orders[id]);
  const approved = rd.pair && r.orderIds.includes(rd.pair.orderId) && rd.pair.stage === 'approved';
  region(
    part('order'),
    `<div class="r-order"><div class="r-order-id">Rider ${r.number} · ${orders.map((o) => `Order ${esc(o.code)}`).join(' + ')}</div>
      <div class="muted small">${orders.map((o) => esc(o.restaurant)).join(' + ')} → ${esc(sc.hostelName)}</div></div>
      <div class="r-tags"><span class="r-tag">${gate} pickup confirmed</span>${approved ? `<span class="r-tag ok">Approved collector · ${nameOf(sc, rd.pair.collector)}</span>` : ''}</div>`,
  );

  const status =
    r.phase === 'to_gate'
      ? ['Heading to the gate', r.eta != null ? `Reach ${gate} around ${fmtTime(r.eta)}` : 'No ETA right now']
      : r.phase === 'at_gate'
        ? [`At ${gate}`, `Waiting ${fmtTimer(now - r.arriveAt)} · simulated timer`]
        : ['Done at the gate', `Waited ${fmtMinutes(r.waitMs)} · timer stopped at ${fmtTime(r.leftAt)}`];
  region(part('timer'), `<div class="r-status"><div class="r-status-title">${esc(status[0])}</div><div class="muted">${esc(status[1])}</div></div>`);

  const many = r.orderIds.length > 1;
  const collectors = new Set(r.orderIds.map((id) => rd.bags[id].holder ?? handTo(sc, rd, id).id));
  const rows = r.orderIds.map((id) => bagRow(ctx, r, id, { many })).join('');
  region(
    part('boxes'),
    `<div class="r-box night"><div class="r-box-title">Hand over at</div><b>${esc(meetingPoint(campus))}</b>
      <div class="small">Locked at checkout. Each bag needs its own PIN.</div></div>
    <div class="r-box"><div class="r-box-title">${many ? `${r.orderIds.length} bags · ${collectors.size === 1 ? '1 collector' : `${collectors.size} customers`}` : 'Bag'}</div>${rows}</div>`,
  );
  region(part('pad'), pad(ctx, pinTarget(state, rd)?.rider === r ? pinTarget(state, rd) : null));
}

// ---- Panel cards -------------------------------------------------------------------------------

const REASON_TEXT = {
  not_roommate: () => 'not a roommate',
  other_wing: () => 'other wing',
  unverified: () => 'not verified',
  collector_cash: (a) => `${a} pays cash`,
  collector_left: (a) => `${a} headed back`,
  collector_busy: (a) => `${a} has a pickup`,
  cash: () => 'pays cash',
  other_gate: () => 'other gate',
  collected: () => 'collected',
  on_the_way: () => 'on the way',
  no_eta: () => 'no ETA',
  outside_window: () => `not within ${CAP_MIN} min`,
};

export function rmEligibilityCard({ sc, rd }) {
  const a = nameOf(sc, sc.collectorId);
  const rows = rd.candidates
    .map((c) => {
      const pairStage = rd.pair?.owner === c.personId && rd.pair.stage !== 'ended' ? rd.pair.stage : null;
      const verdict = pairStage
        ? `<span class="ok">${pairStage === 'offered' ? 'invited' : pairStage === 'approved' ? 'approved' : 'collected'}</span>`
        : c.ok
          ? '<span class="ok">✓ can invite</span>'
          : `<span class="muted">${REASON_TEXT[c.reason]?.(a) ?? esc(c.reason)}</span>`;
      const circle = c.roommate ? 'Roommate' : `Wing ${esc(c.wing)}${c.verified ? '' : ' · unverified'}`;
      return `<tr><td>${esc(c.name)}</td><td>${circle}</td><td>${c.eta != null ? fmtTime(c.eta).replace(' PM', '') : '—'}</td><td>${verdict}</td></tr>`;
    })
    .join('');
  const aEta = rd.collector.eta;
  return `<div class="panel-title">Who ${a} can invite <span class="muted">demo profiles</span></div>
    <table class="runs elig"><thead><tr><th>Student</th><th>Circle</th><th>Bag due</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <p class="fineprint">${a}'s bag is due ${aEta != null ? fmtTime(aEta) : '—'}, so the window runs to ${aEta != null ? fmtTime(aEta + CAP_MIN * MIN) : '—'}. Wing matching is ${sc.wing ? 'on' : 'off (roommate only)'}. Both people must still agree to each pickup.</p>`;
}

export function rmControls({ state, clock }, scenarioSwitch) {
  const speeds = [1, 10, 20, 40].map((s) => `<option value="${s}" ${s === clock.speed ? 'selected' : ''}>${s}×</option>`).join('');
  const runs = Object.entries(RUNS)
    .map(([v, r]) => `<option value="${v}" ${v === state.rm.run ? 'selected' : ''}>${esc(r.label)}</option>`)
    .join('');
  const pays = Object.entries(PAYMENTS)
    .map(([v, label]) => `<option value="${v}" ${v === state.rm.payment ? 'selected' : ''}>${esc(label)}</option>`)
    .join('');
  return `${scenarioSwitch}
    <div class="ctl-row">
      <button class="btn" data-action="${clock.running ? 'pause' : 'play'}">${clock.running ? '❚❚ Pause' : '▶ Play'}</button>
      <label class="speed">Speed <select data-change="speed">${speeds}</select></label>
      <button class="btn btn-ghost" data-action="reset">Reset</button></div>
    <button class="btn btn-primary wide" data-action="rm-story">▶ Play: ${esc(RUNS[state.rm.run].label.toLowerCase())}</button>
    <label class="check"><input type="checkbox" data-change="autopause" ${state.autoPause ? 'checked' : ''}> Pause at key moments</label>
    <div class="divider"></div>
    <label class="field"><span>Run</span><select data-change="rm-run">${runs}</select></label>
    <label class="field"><span>Payment</span><select data-change="rm-payment">${pays}</select></label>
    <label class="check"><input type="checkbox" data-change="rm-wing" ${state.rm.wing ? 'checked' : ''}> Wing matching (opt-in): verified members of the same wing can be invited too</label>
    <p class="hint">Changing these starts a new session. The session is saved in this browser, so a refresh keeps every outcome.</p>`;
}

const OUTCOME = {
  shared: 'shared',
  late: 'unpaired (late)',
  expired: 'pass expired',
  declined: 'declined',
  withdrawn: 'withdrawn',
  cancelled: 'cancelled',
  owner_collected: 'self pickup',
  not_eligible: 'lapsed',
  solo: 'no offer',
};

export function rmResultsCard({ state }) {
  if (!state.rmRuns.length) {
    return `<div class="panel-title">Results</div><p class="small muted">Finished roommate runs appear here.</p>`;
  }
  const round = (m) => Math.round(m);
  const rows = state.rmRuns
    .map((r) => {
      const run = `${RUNS[r.run]?.short ?? ''}${r.payment !== 'prepaid' ? ' · cash' : ''}${r.wing ? ' · wing' : ''}`;
      return `<tr><td>${esc(run)}</td><td>${OUTCOME[r.outcome] ?? esc(r.outcome)}</td><td>${r.gateTrips} (solo ${r.soloTrips})</td>
        <td>${round(r.collectorExtraMin)}</td><td>${r.riderWaits.map((w) => round(w.min)).join(' / ')}</td></tr>`;
    })
    .join('');
  return `<div class="panel-title">Results <button class="link-btn" data-action="rm-clear-runs">Clear</button></div>
    <table class="runs"><thead><tr><th>Run</th><th>Outcome</th><th>Gate trips</th><th>Collector extra (min)</th><th>Rider waits (min)</th></tr></thead>
    <tbody>${rows}</tbody></table>
    <p class="fineprint">Simulated with placeholder timings, not findings. Gate trips are student trips to the gate; "solo" is the count if each student collected their own bag.</p>`;
}
