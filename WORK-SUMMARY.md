# Campus Night Mode: what has been done

Swiggy Food for Thought 2.0 · status as of 3 Dec 2026 (roommate pickup added later the same day)

## In short

- **Idea:** Campus Night Mode. It plans the gate pickup when a late hostel order can't come in after the campus cutoff (10 PM on our campus).
- **Prototype:** a working web app in this folder, built on Swiggy MCP, with a simulated rider app. It now follows the team's project brief.
- **Second scenario:** roommate pickup, added the same day as a separate Sample-data story (see section 3). The pitch still leads with individual gate pickup.
- **README:** [README.md](README.md) has how to run it, the demo video script, the decisions at the gate and the campus pilot plan.
- **Business case deck:** 5 slides, private: https://claude.ai/artifact/1pDpzjCFEkSXSKSWAiyQhb. Research numbers are left as `[__]` gaps for the pilot.
- **Tests:** 37 automated tests, all passing (`npm test`): 22 for the main story and 15 for roommate pickup.

## 1. Competition facts we built around

| Item | Detail |
|---|---|
| Question | What should Swiggy build next for India's college students? |
| Dates | Register by 7 Dec 2026 · submit by 22 Dec · Round 1 results 31 Dec · finale 15 Jan 2027 |
| Business case (70%) | PDF, up to 5 slides: Campus Insight, Proposed Solution, User Journey & Experience, Business Impact, Execution Plan (cost, dependencies, risks, metrics) |
| Validation | At least one campus-level check (survey, interviews, observation, experiment or concept test), and how it shaped the solution |
| Prototype video (30%) | Preferably a web app, ideally using Swiggy MCP |
| Publishing | Nothing may be published or shared publicly without Swiggy's approval |

## 2. The idea and why it was chosen

- **The problem:** our campus stops admitting riders at 10 PM. A student who orders at 9:40 PM expecting hostel delivery can end up collecting at the Main Gate when the kitchen runs late, and nobody planned for it.
- **The choice:** of the alternatives discussed, the gate handoff was recommended because it is specific to campus life, small enough to pilot, and uses data Swiggy already has: the rider's live ETA, the address and the rider app.
- **Ruled out:** student relay runners (food safety, hostel rules) and heated lockers (hardware cost, campus approval). These appear in the deck as "What we ruled out".
- **Brief:** the team's own project brief (pasted 3 Dec) is now the spec, and everything below follows it.

## 3. What the prototype does

### Feature 1: cutoff warning at checkout

- Checkout warns when the rider's estimated **gate arrival is 9:50 PM or later**, or the arrival range overlaps that window. 9:50 PM is the 10 PM cutoff minus a 10-minute warning lead.
- The warning explains the rule, names the gate and shows the walk from the student's hostel.
- **Place order** stays blocked until the student ticks **Collect at Main Gate · Security booth**, or picks a faster restaurant (the card links to places that reach campus in time).
- Once confirmed, the pickup is **locked** on both phones, even if the food is early.

### Feature 2: timed walking reminder

- **Leave time = the rider's gate ETA − the student's walk.** It is recalculated whenever the ETA changes.
- If the leave time has already passed when a new ETA arrives, the student is prompted at once.
- With **no ETA**, the meeting point stays visible and no timed prompt goes out until a fresh estimate arrives.
- If the student has already tapped **I'm on my way**, a new ETA only updates the rider's arrival time; the "on my way" status stays.
- The rider sees the student's realistic arrival time, and "Student notified" appears only after the prompt is sent.

### Matching gate badge

- Both phones show the same high-contrast badge: a coloured shape, a number and a written label, such as **Blue triangle · 27**.
- Pickups waiting at the same gate always get distinct badges, and each badge is retired at handoff.
- The badge only helps the pair find each other. Swiggy's usual delivery check still applies.

### The demo story: one order, two outcomes

A Hostel B student orders at 9:40 PM. The gate estimate is 9:54 PM and the walk is 12 minutes.

| Outcome | What happens | Rider waited | Student waited | Calls |
|---|---|---|---|---|
| Kitchen runs late | At 9:41 the ETA moves to 10:05, so the plan becomes "Leave at 9:53 PM". They meet at 10:05 by the badge | 0 min | 0 min | 0 |
| Kitchen finishes early | At 9:41 the ETA moves to 9:48, so the student is prompted at once and arrives about 9:53. The rider stays at the locked gate and sees "5 min until they arrive" | 5 min | 0 min | 0 |
| Night Mode off, kitchen late | No warning. The rider can't come in at 10:05 and calls at 10:05, 10:10 and 10:15. The student had expected hostel delivery | 13 min | 0 min | 3 |
| ETA drops out | From 9:41 to 9:46: "Waiting for a fresh ETA", with no timed prompt. At 9:46 a 10:00 estimate sets the reminder for 9:48 | | | |

These waits come from **placeholder timings** in the simulation. They are not findings and must not be quoted in the deck.

### Second scenario: roommate pickup

Added on 3 Dec from the team's roommate proposal. It's a separate Sample-data story (**Story: Roommate pickup** in the panel) and doesn't change the one-order story.

- **The story:** Rohan and Kabir share a room in Hostel B and order separately, both prepaid. Rohan's rider is due at 10:05 PM and Kabir's at 10:07. Rohan offers to bring Kabir's bag back; Kabir approves that one order.
- **Three phones:** the collector (Rohan), the bag owner (Kabir) and the riders (one tab per rider, or one "2 bags · 1 collector" card when a rider carries both).
- **Consent:** the owner approves or picks **Collect myself**, and can withdraw until the bag is handed over. Only the owner's **Received at hostel** tap completes the handoff.
- **Five-minute cap:** the deadline is the collector's rider ETA + 5, fixed at that rider's arrival + 5. The pair is undone at once if the second bag's ETA moves past it, and an unused pass expires at the deadline. The owner's walking reminder is on hold while the pass is active and comes back straight after.
- **PINs:** each bag has its own PIN and confirmation. A pass PIN is single-use; wrong, expired, cancelled or reused PINs leave the bag pending.
- **Who can be invited:** roommate only by default. An opt-in **Wing matching** box also allows verified members of the same wing (seeded profiles: Dev qualifies, Arjun is in another wing, Sam is unverified). Cash on delivery on either order rules it out.
- **Saved session:** the session is stored in the browser and replayed from its events, so a refresh can't bring back a used or cancelled pass.

| Run | What happens | Gate trips | Collector's extra wait | Rider waits |
|---|---|---|---|---|
| Both bags on time | 10:05 own bag, 10:07 pass PIN, Kabir confirms at 10:19 | 1 instead of 2 | 2 min | 0 / 0 |
| Second bag delayed | At 10:06 Kabir's ETA moves to 10:20, so the pair is undone; Kabir is reminded at 10:08 and collects at 10:20 | 2 | 0 | 0 / 0 |
| One rider, both bags | One card, two separate confirmations | 1 instead of 2 | under 1 min | 0 |

These are simulated with placeholder timings, not findings.

### Controls (left panel, Sample data)

- **Night Mode:** On, or Off (today's app).
- **Walking reminder:** Timed, or Usual (the same landmark and badge, but no timed prompt; this is the pilot's comparison group).
- **Kitchen update:** runs late (+11 min), finishes early (−6 min), no change, or ETA drops out for 5 minutes.
- **Play the 9:40 PM story,** with optional pauses and captions at each key moment, plus speed controls and a results table.

### Campus setup page (`/setup`)

- Cutoff and reopen times, gate name, meeting landmark, the rider's time from the gate to a hostel, and each hostel's walk.
- **New:** how many minutes before the cutoff the warning starts (default 10), with guidance: 15 means a warning from 9:45 PM; 0 if the cutoff only limits entry.
- **New:** a "Security has confirmed" box, which makes checkout say the last entry time is confirmed.
- A live preview of the checkout card.

### Live Swiggy mode (read-only)

- Connects to Swiggy's MCP Food server through the local server, with OAuth sign-in. Tokens are kept in memory only.
- Only five read tools are allowed: `get_addresses`, `search_restaurants`, `get_restaurant_menu`, `track_food_order` and `get_food_delivery_status`. The prototype never builds carts, orders or pays.
- **Field test log** for the pilot:
  - expected pickup (asked right after payment) and actual pickup;
  - **Now** buttons for rider at the gate, student left, student at the gate and handoff;
  - separate counters for calls about timing and calls to find each other;
  - the reminder group's prompt time, the gate ETA it used and the walk estimate, saved automatically;
  - **Copy as a spreadsheet row**, with anything not recorded copied as `missing`.
- A **Flip a coin** button assigns the next order to the timed reminder or usual pickup.

### Safety built in

- The server listens on 127.0.0.1 only and rejects requests with a different Host header.
- Every change request needs an extra header, so other websites can't drive the server.
- Campus settings are validated, with readable errors.

## 4. Changes made on 3 Dec to match the project brief

| Area | Change |
|---|---|
| `lib/campus.js` | New settings `warnLeadMin` (default 10) and `lastEntryConfirmed`. The lead must be shorter than the hours riders may enter. Older saved settings still load |
| `public/js/nightmode.js` | Last entry time (cutoff − lead), warning window, the rule sentence for checkout, the leave plan (wait / leave now / no ETA), and badge assignment with distinct badges per gate |
| `public/js/sim.js` | Rewritten around the kitchen update: the first gate ETA, an update 1 minute later (late, early, none, or a gap with no ETA), locked gate pickup, rescheduling prompts |
| `public/js/student.js` | Rewritten checkout card (rule, rider at the gate, walk, meeting point, confirm box), "Plan to leave at", "Leave now" and "Waiting for a fresh ETA" cards, a locked pickup card with the badge, a "Hostel delivery" filter, the new field test log, and the done screen with the retired badge and unexpected-pickup note |
| `public/js/rider.js` | "Main Gate pickup confirmed" and "Student notified" tags, a locked handover box, the badge, the student's arrival time and the gap, and the other pickups at the booth |
| `public/js/main.js` | New story timeline and captions for both outcomes, prompt recording, Live order fields for the pilot, coin flip, log actions, and the spreadsheet row with `missing` |
| `public/js/panel.js`, `map.js` | Kitchen and reminder controls, a results table with kitchen, pickup and waits, and the last-entry status on the clock and map |
| `public/js/ui.js`, `public/css/app.css` | Badge chip (SVG shape, number and label) and styles for the new cards and log |
| `public/js/data-sample.js` | Story restaurant now takes 12–20 min (16 typical), so a 9:40 order reaches the gate at 9:54. Chai takes 8–12 min, so one place still makes hostel delivery |
| `public/setup.html`, `setup.js` | Warning lead field, the confirmed box, and an updated preview |
| `test/` | New tests for the warning window, leave plan, badges and campus validation, and simulation tests for every outcome above (22 in total) |
| `README.md` | Rewritten for the brief: features, demo script, decisions at the gate, campus pilot, pilot measures, the two hypotheses and placeholder timings |
| `public/js/roommate.js` (new) | Roommate pickup rules: seeded profiles, eligibility, offer window, five-minute cap, passes and PINs, the three demo runs, and saving the session |
| `public/js/roommate-view.js` (new) | Collector, owner and rider screens (with a PIN keypad), the "Who Rohan can invite" table and the roommate results table |
| `public/index.html`, `main.js`, `panel.js`, `app.css` | A third phone, the Story switch, roommate actions, captions and autopilot, and the saved session |
| `test/roommate.test.js` (new) | 15 tests covering every acceptance check in the roommate brief |
| `README.md` | New "Roommate pickup" section and roommate pilot research |

## 5. What was checked, and what wasn't

**Checked in the browser:**

- all three roommate runs end to end; by hand, the invitation card, decline, withdraw, re-offer with a new PIN, wrong and old PINs on the rider keypad, cash on delivery, wing matching, and a page refresh mid-run and after the end;
- the one-order story still finishes as before;
- the late and early outcomes end to end, with the brief's times;
- the ETA drop-out case and the Night Mode off baseline;
- the Campus setup preview (nothing was saved; the defaults are in use);
- the new Live-mode screens, drawn with a made-up order;
- no console errors on any of these pages.

**Not checked:**

- **Live mode against a real Swiggy account.** It needs your own Swiggy sign-in, and Swiggy may need to approve the app first. Claude did not click **Connect Swiggy**; do that yourself if you want to try it.
- The checkbox tick on the deck's journey slide only draws inside the Slides viewer, not in the local preview.

## 6. The business case deck

https://claude.ai/artifact/1pDpzjCFEkSXSKSWAiyQhb (private; share or export it only once the team is happy)

| Slide | Content |
|---|---|
| 1 · Campus Insight | A 9:40 PM hostel order can become an unplanned gate pickup. Gaps for: % of 9:30–9:55 PM buyers expecting hostel delivery, unexpected gate pickups, and the median rider wait with calls. Key insight: information is missing before payment and after it |
| 2 · Proposed Solution | Cutoff warning, timed walking reminder and matching badge. Why Swiggy, and what we ruled out |
| 3 · User Journey | Phones at 9:40 (checkout), 9:41 (student prompted when the food is early) and 9:48 (rider waits at the locked gate), plus both outcomes in words |
| 4 · Business Impact | Table of what the pilot measures (today vs Night Mode), and two hypotheses: batch 2–3 orders at one gate, and win back late-night riders. These need Swiggy's offer and trip records. The batching hypothesis ends with one sentence on roommate pickup as its student-side version, the only place the deck mentions the second scenario |
| 5 · Execution Plan | Set up, then the two pilot tests (one hostel, one gate), then scale with Swiggy. Success metrics, cost and dependencies, risks |

## 7. What the team still needs to do

1. **Confirm the rule with security:** does 10 PM govern entry or exit? Time a rider's full trip (gate → hostel → handoff → gate) and set the warning lead in Campus setup. The prototype assumes riders must be outside by 10 PM.
2. **Time the walk** from the pilot hostel to the gate and enter it in Campus setup.
3. **Run the campus pilot** (README, "Campus pilot"):
   - the checkout warning test: a baseline first, then the warning;
   - the reminder test: a coin flip between timed reminder and usual pickup.

   Use anonymous observation numbers.
4. **Fill the deck's `[__]` gaps** with pilot results, team and college names, and dates.
5. **Record the prototype video** using the README's demo script. Sample data is enough; Live mode is optional.
6. **Ask Swiggy or the organisers for MCP access** if you want to show real data, and don't publish anything without Swiggy's approval.
7. **Replace the placeholder timings** in `public/js/sim.js` once real numbers exist.

## 8. How to run

```powershell
npm install
```

```powershell
npm start
```

Open http://localhost:3000 (Campus setup at http://localhost:3000/setup). Run the tests with `npm test`.
