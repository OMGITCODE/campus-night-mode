// Campus rules that Night Mode uses. They're edited on the Campus setup page
// and saved to data/campus.json.

export const DEFAULT_CAMPUS = Object.freeze({
  campusName: 'Our campus',
  cutoff: '22:00', // the campus rule: riders must stop at the gate (or be back outside) from this time
  reopen: '06:00', // riders may enter again from this time
  // Checkout starts warning this many minutes before the cutoff. 10 is a first
  // allowance for a rider to go from the gate to a hostel, hand over and come
  // back out. Time the full trip and confirm the rule with security, then adjust.
  warnLeadMin: 10,
  lastEntryConfirmed: false, // true once security confirms riders can't come in after (cutoff - warnLeadMin)
  gateName: 'Main Gate',
  landmark: 'Security booth',
  riderGateToHostelMin: 2, // how long a rider takes from the gate to a hostel when allowed in
  hostels: [
    { id: 'A', name: 'Hostel A', walkMin: 8 },
    { id: 'B', name: 'Hostel B', walkMin: 12 },
  ],
});

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function text(value, field, max) {
  if (typeof value !== 'string') throw new Error(`${field} must be text.`);
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${field} can't be empty.`);
  if (trimmed.length > max) throw new Error(`${field} is too long (${max} characters at most).`);
  return trimmed;
}

function wholeNumber(value, field, min, max) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) {
    throw new Error(`${field} must be a whole number from ${min} to ${max}.`);
  }
  return n;
}

function time(value, field) {
  const t = text(value, field, 5);
  if (!TIME.test(t)) throw new Error(`${field} must look like 22:00.`);
  return t;
}

/** Returns a clean copy of the campus settings, or throws an Error with a readable message. */
export function validateCampus(input) {
  if (!input || typeof input !== 'object') throw new Error('Campus settings are missing.');

  const cutoff = time(input.cutoff, 'Cutoff time');
  const reopen = time(input.reopen, 'Reopen time');
  if (cutoff === reopen) throw new Error('Cutoff and reopen times must be different.');
  const minutes = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
  const openMin = (minutes(cutoff) - minutes(reopen) + 1440) % 1440;
  const warnLeadMin = wholeNumber(input.warnLeadMin ?? DEFAULT_CAMPUS.warnLeadMin, 'Warning lead time', 0, 60);
  if (warnLeadMin >= openMin) throw new Error('The warning lead time must be shorter than the time riders may enter.');

  if (!Array.isArray(input.hostels) || input.hostels.length < 1 || input.hostels.length > 8) {
    throw new Error('Add between 1 and 8 hostels.');
  }
  const ids = new Set();
  const hostels = input.hostels.map((h, i) => {
    const id = text(String(h?.id ?? ''), `Hostel ${i + 1} id`, 20);
    if (ids.has(id)) throw new Error(`Two hostels have the same id "${id}".`);
    ids.add(id);
    return {
      id,
      name: text(h?.name, `Hostel ${i + 1} name`, 40),
      walkMin: wholeNumber(h?.walkMin, `Walking time for hostel ${i + 1}`, 1, 60),
    };
  });

  return {
    campusName: text(input.campusName, 'Campus name', 60),
    cutoff,
    reopen,
    gateName: text(input.gateName, 'Gate name', 40),
    landmark: text(input.landmark, 'Meeting landmark', 60),
    riderGateToHostelMin: wholeNumber(input.riderGateToHostelMin, 'Rider time from gate to hostel', 0, 30),
    // Older saved settings don't have these two, so they fall back to the defaults.
    warnLeadMin,
    lastEntryConfirmed: input.lastEntryConfirmed === true,
    hostels,
  };
}
