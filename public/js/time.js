// Small time helpers shared by the browser code and the tests.

export const MIN = 60_000;

/** "9:40 PM" */
export function fmtTime(ts) {
  const d = new Date(ts);
  const h = d.getHours();
  const m = d.getMinutes();
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** "9:53–10:08 PM", or "11:50 PM–12:05 AM" when the range crosses AM/PM */
export function fmtRange(start, end) {
  const a = fmtTime(start);
  const b = fmtTime(end);
  return a.slice(-2) === b.slice(-2) ? `${a.slice(0, -3)}–${b}` : `${a}–${b}`;
}

/** "9:40:20" (for the demo clock) */
export function fmtSeconds(ts) {
  return String(new Date(ts).getSeconds()).padStart(2, '0');
}

/** "22:00" -> "10 PM", "22:30" -> "10:30 PM" */
export function fmtHHMM(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const hour = `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''}`;
  return `${hour} ${h >= 12 ? 'PM' : 'AM'}`;
}

/** Whole minutes, never negative: "0 min", "13 min" */
export function fmtMinutes(ms) {
  return `${Math.max(0, Math.round(ms / MIN))} min`;
}

/** "3:05" for a running timer */
export function fmtTimer(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Today's date at the given "HH:MM" plus extra minutes, in local time. */
export function todayAt(hhmm, plusMinutes = 0, base = Date.now()) {
  const [h, m] = String(hhmm).split(':').map(Number);
  const d = new Date(base);
  d.setHours(h, m, 0, 0);
  return d.getTime() + plusMinutes * MIN;
}
