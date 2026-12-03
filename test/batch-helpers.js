// Shared set-up for the Menu by Request tests: the default campus and a player
// for the scripted runs that fills in the markers the way the app does.
import { buildBatch, deriveBatch, previewReserve, storyPlan, DEFAULT_QUOTE, MEERA } from '../public/js/batch.js';

export const campus = {
  hostels: [
    { id: 'A', name: 'Hostel A', walkMin: 8 },
    { id: 'B', name: 'Hostel B', walkMin: 12 },
  ],
  gateName: 'Main Gate',
  landmark: 'Security booth',
};
export const base = new Date(2026, 11, 6, 8, 0).getTime(); // a Sunday
export const make = (opts = {}) => buildBatch({ base, campus, ...opts });

/** Plays a run's script to the end and returns the events and the final view. */
export function playStory(run, quote = DEFAULT_QUOTE) {
  const sc = make({ run });
  const steps = storyPlan(sc, quote);
  const events = [];
  let seq = 0;
  let shown = null;
  const notes = [];
  for (const step of steps) {
    const v = deriveBatch(sc, events, step.at);
    if (step.ui?.sheet) shown = previewReserve(v, MEERA, step.ui.sheet);
    for (const ev of step.events ?? []) {
      const e = { ...ev, t: step.at, seq, id: `e-${seq}` };
      seq++;
      if (e.type === 'reserve' && e.slot === 'preview') e.slot = shown?.ok ? shown.slot : null;
      if (e.type === 'scan' && e.pin === 'own') {
        const bag = v.bags.find((b) => b.student === e.student);
        e.bagId = bag?.id ?? null;
        e.pin = bag?.pin ?? '';
        delete e.student;
      }
      if (e.type === 'payment' && e.ref === 'last') e.ref = v.lastPaidRef;
      events.push(e);
    }
    if (step.note) notes.push({ note: step.note, at: step.at, view: deriveBatch(sc, events, step.at) });
  }
  const last = steps.at(-1).at;
  return { sc, steps, events, shown, notes, end: deriveBatch(sc, events, last), at: (t) => deriveBatch(sc, events, t) };
}
