// The Campus setup page: edit the gate rule and hostels, preview the warning, save.

import { campusApi } from './data-live.js';
import { esc } from './ui.js';
import { fmtHHMM, fmtRange, fmtTime, todayAt } from './time.js';
import { lastEntry, ruleSentence } from './nightmode.js';

const form = document.querySelector('#campus-form');
const hostelsEl = document.querySelector('#hostels');
const statusEl = document.querySelector('#status');
const previewEl = document.querySelector('#preview');
const FIELDS = ['campusName', 'cutoff', 'reopen', 'gateName', 'landmark', 'riderGateToHostelMin', 'warnLeadMin'];
const lastEntryEl = document.querySelector('#last-entry');

let hostels = [];

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.className = isError ? 'error' : 'muted';
}

function fill(campus) {
  for (const name of FIELDS) form.elements[name].value = campus[name];
  form.elements.lastEntryConfirmed.checked = campus.lastEntryConfirmed === true;
  hostels = campus.hostels.map((h) => ({ ...h }));
  renderHostels();
  preview();
}

function renderHostels() {
  hostelsEl.innerHTML = hostels
    .map(
      (h, i) => `<div class="hostel-row" data-i="${i}">
        <label>Name <input data-field="name" value="${esc(h.name)}" maxlength="40" required></label>
        <label>Walk to the gate (min) <input data-field="walkMin" type="number" min="1" max="60" value="${esc(h.walkMin)}" required></label>
        <button type="button" class="btn btn-ghost btn-small" data-remove="${i}" ${hostels.length <= 1 ? 'disabled' : ''}>Remove</button>
      </div>`,
    )
    .join('');
}

function newId() {
  let id;
  do {
    id = `H${Math.random().toString(36).slice(2, 7)}`;
  } while (hostels.some((h) => h.id === id));
  return id;
}

function read() {
  const value = (name) => form.elements[name].value;
  return {
    campusName: value('campusName'),
    cutoff: value('cutoff'),
    reopen: value('reopen'),
    gateName: value('gateName'),
    landmark: value('landmark'),
    riderGateToHostelMin: Number(value('riderGateToHostelMin')),
    warnLeadMin: Number(value('warnLeadMin')),
    lastEntryConfirmed: form.elements.lastEntryConfirmed.checked,
    hostels: hostels.map((h) => ({ id: h.id, name: h.name, walkMin: Number(h.walkMin) })),
  };
}

function preview() {
  const c = read();
  const far = [...c.hostels].sort((a, b) => b.walkMin - a.walkMin)[0];
  const lead = Number.isInteger(c.warnLeadMin) && c.warnLeadMin >= 0 ? c.warnLeadMin : 0;
  if (!/^\d\d:\d\d$/.test(c.cutoff) || !far) {
    previewEl.textContent = 'Set a cutoff time and at least one hostel to see the preview.';
    lastEntryEl.textContent = '';
    return;
  }
  const last = lastEntry({ ...c, warnLeadMin: lead });
  lastEntryEl.textContent = `Checkout warns when the rider would reach the gate at ${fmtHHMM(last)} or later.`;
  const gateEta = todayAt(last, 4);
  const range = fmtRange(todayAt(last, 0), todayAt(last, 8));
  previewEl.innerHTML = `<div class="card night-card">
    <div class="night-title"><span class="moon" aria-hidden="true">☾</span>Your rider may not be able to come in</div>
    <p>${esc(ruleSentence({ ...c, warnLeadMin: lead }, far.name))}</p>
    <dl class="facts"><dt>Rider at ${esc(c.gateName)}</dt><dd>around ${esc(fmtTime(gateEta))} <span class="muted">(${esc(range)})</span></dd>
      <dt>Your walk</dt><dd>${esc(far.walkMin)} min from ${esc(far.name)}</dd></dl>
    <div class="meet"><span class="meet-label">Meeting point</span><b>${esc(c.gateName)} · ${esc(c.landmark)}</b></div>
    <label class="check"><input type="checkbox" disabled> Collect at ${esc(c.gateName)} · ${esc(c.landmark)}</label></div>`;
}

hostelsEl.addEventListener('input', (e) => {
  const row = e.target.closest('.hostel-row');
  if (!row) return;
  hostels[Number(row.dataset.i)][e.target.dataset.field] = e.target.value;
  preview();
});

hostelsEl.addEventListener('click', (e) => {
  const i = e.target.dataset.remove;
  if (i === undefined || hostels.length <= 1) return;
  hostels.splice(Number(i), 1);
  renderHostels();
  preview();
});

document.querySelector('#add-hostel').addEventListener('click', () => {
  if (hostels.length >= 8) return setStatus('8 hostels at most.', true);
  hostels.push({ id: newId(), name: `Hostel ${String.fromCharCode(65 + hostels.length)}`, walkMin: 10 });
  renderHostels();
  preview();
});

form.addEventListener('input', preview);

form.addEventListener('submit', async (e) => {
  e.preventDefault();
  setStatus('Saving…');
  try {
    fill(await campusApi.save(read()));
    setStatus('Saved. Reload the demo to use the new rules.');
  } catch (err) {
    setStatus(err.message, true);
  }
});

document.querySelector('#defaults').addEventListener('click', async () => {
  try {
    fill(await campusApi.defaults());
    setStatus('Defaults loaded. Press Save to keep them.');
  } catch (err) {
    setStatus(err.message, true);
  }
});

campusApi
  .get()
  .then(fill)
  .catch((err) => setStatus(err.message, true));
