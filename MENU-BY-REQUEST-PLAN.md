# Campus Menu by Request: how I'll build it

This is the implementation plan for your approved spec, now updated with the review's three changes. Where the spec or review leaves a detail open, I say which way I'll go; those choices are collected under "My interpretations" near the end.

**Status (3 Dec 2026): built.** The rules are in `public/js/batch.js`, the screens in `public/js/batch-view.js`, and the wiring in `main.js` and `panel.js`. `npm test` passes 61 tests, 24 of them for this scenario (`test/batch.test.js`). All four runs, a 16 at ₹95 quote and the test controls were checked in the browser. Every number in the runs table below matched. How to use it is in the README's "Campus Menu by Request" section. Two small additions beyond this plan:
- the scripted story skips the quiet stretches (9:00–9:30 AM, and the afternoon before Meera reserves) so the video doesn't wait on an idle board;
- a `quiet` option lets the tests drive reservations without the sample students.

## What changed after the review

| Review point | What the plan now does |
|---|---|
| 1. Show demand before the kitchen posts | The story opens with a **request board**. Students ask for a Sunday dish at no cost. The kitchen sees the request counts and answers the top one with an offer (₹89, minimum 20). Requests and paid reservations are counted separately, and the results show the gap |
| 2. Show the pickup window before paying | Before Meera approves ₹178, she sees "8:15 PM at Main Gate · 12-minute walk · leave by 8:03 PM". Her bag's slot is reserved when she approves, and freed if her reservation is cancelled, fails, is released or is refunded |
| 3. The minimum comes from a real kitchen | The runs read the **minimum, price and the kitchen's reason** from the kitchen's offer form instead of fixed numbers. Once you have a real quote (say 16 portions at ₹95), you type it in and every run follows it. The README gets the kitchen questions from the review |

The video storyline follows Meera through one decision: request, offer, reserve 2, reminder, collection. "Expires one short" is the alternate ending. The two payment-failure runs stay as checks for judges who ask, but aren't part of the main video.

## How it works inside

As in the roommate story, everything on screen comes from one pure function:

```
deriveBatch(offer, events, now) → what every phone and panel card shows
```

- **Events** are what people did: request a dish, post an offer, reserve, cancel, fail the next capture, replay a payment, hand over to the attendant, enter a PIN.
- **Ordering:** each event has an ID, a simulated time and a sequence number, and events are applied in sequence order. An event whose ID was already applied is skipped.
- **Scheduled moments are calculated from the clock.** These are the 5:00 PM close, the 7:55 PM drop, the walking reminders and the 9:00 PM close. They aren't stored, so jumping forward or refreshing applies each one exactly once.
- **Saving:** the offer, the event log and the clock are saved together in the browser (key `campus-night-mode.batch.v1`). A refresh can't charge twice or bring back a released hold.

### States

| Thing | States |
|---|---|
| A dish request | requested; once the kitchen posts that dish, the requester is notified. A request costs nothing and holds no capacity |
| The batch | requests open → offer posted (reservations open) → capturing (minimum reached once) → confirmed (ticket issued) → frozen at 5 PM, or expired at 5 PM if below the minimum → at the gate (7:55) → closed (9 PM) |
| A reservation | held → paid, or payment failed, cancelled, released, refunded |
| A bag | slot reserved (at approval) → packed (5 PM) → at the gate → collected (with time), or not collected at 9 PM |

### The rules

0. **Requests.** One request per student per dish, free, before the offer is posted. The kitchen sees students per dish. Requests never create holds, capacity or a ticket.
1. **Capacity is reserved once.** Held and paid portions take capacity; failed, cancelled, released and refunded portions give it back while sales are open.
   - One check covers the maximum (30), the per-student total (4, across repeat requests) and a free slot.
   - A request that doesn't fit is refused with the reason ("Only 1 portion left", "Limit is 4 per student"). It is never quietly reduced.
2. **The slot is shown before paying.** The reserve screen shows the slot she would get: the first slot with room, eight bags per slot, 8:00/8:15/8:30/8:45. It also shows the walk and the leave time.
   - **At approval:** that slot is reserved for her bag.
   - **If the slot filled meanwhile:** approval is refused and the new slot is shown. She is never moved silently.
   - **A student who already has a bag** keeps its slot; more portions go in the same bag.
   - **Freed slots:** a cancelled, failed, released or refunded reservation frees its slot for later students.
3. **Capture starts the first time held + paid reaches the minimum.** Every active hold is captured in that same event.
   - **Failed capture:** drops that reservation with a notice, and frees its portions and slot.
   - **New reservations:** from then until 5 PM, each new reservation is charged at once.
   - **Cancelling:** only possible before capture starts. The student sees this before approving: "You can cancel until payments are taken. If the batch doesn't run after payment, you'll get a simulated refund."
4. **One prep ticket.** It is issued the moment paid portions reach the minimum, and later payments update the same ticket. Holds alone never create one.
5. **Close at 5:00 PM.** Reservations are accepted only strictly before 5:00. At exactly 5:00 the close is applied first, so a reservation stamped 5:00 is refused.
   - **Minimum reached:** the ticket freezes and the packing list is generated by slot.
   - **Below the minimum:** holds are released and payments refunded. Each student sees their own outcome: Released, Refunded or Payment failed.
6. **Duplicate payments.** "Replay payment" re-sends a payment event that already happened. It's ignored, both as a repeated ID and as a second capture of a settled reservation, and the log shows it as ignored.
7. **Bags.** One bag per paid buyer holds all their portions. The walking reminder is slot − walk, using Night Mode's existing `leaveTime()` and the hostel walk from Campus setup.
   - **Badge vs PIN:** the badge helps find the buyer at the gate. Only that bag's PIN, entered after the drop, hands it over.
   - **Scans:** a wrong PIN leaves the bag pending; a repeat scan shows the original collection time. At 9:00 PM only bags still outstanding become Not collected.

## Screens

The app's three phone slots are used as follows (the middle one is the slot the roommate story uses):

| Phone | Morning (requests) | Afternoon (reservations) | Evening (pickup) |
|---|---|---|---|
| **Student** (Meera, Hostel B, 12-min walk) | Request board for Sunday: litti chokha, chole bhature, veg biryani, each with a student count. **Request** button, free | Notification "Your request is on". Offer card: ₹89 all-in, the kitchen's reason for the minimum, quantity 1–4, total, **her slot, walk and leave time**, cancellation terms, then **Approve simulated hold**. Her payment status. Counters for portions and students | Bag, slot, reminder, landmark, badge and PIN, or her outcome (Released, Refunded, Payment failed). A tab switches to **Aisha** (8:00 slot) to show the 7:48 PM reminder |
| **Kitchen** | Request counts per dish | Offer form, prefilled: dish, portion, price, minimum, maximum, slots, "why this minimum". Checks before posting: minimum > 0, maximum ≥ minimum, slots × 8 ≥ maximum. After posting: requested, held and paid portions, buyers, then the prep ticket | Frozen ticket and packing list by slot, or "Batch expired: no prep ticket" |
| **Fulfilment** | "No batch yet" | "Batch run: waiting for 5 PM" | The mock rider arrives at 7:55 and taps **Hand over to attendant (Ravi)**. The same phone then becomes Ravi's: bags by slot, badges, PIN keypad, collected times. Rider time and attendant time are recorded separately |

**Panel (left side):**
- **Story switch:** a third button, Menu by Request.
- **Runs:** Meera's story, Alternate ending, and two payment checks.
- **Clock controls:** the existing play, pause, speed and jump, plus jumps to 11:55 AM, 4:39 PM, 5:00 PM, 7:45 PM and 9:00 PM.
- **Story controls:**
  - Fail next capture;
  - Replay last payment;
  - Add one reservation;
  - Race for the last portion: fills to max − 1, then two students request 1 at the same time.
- **Event log:** every event with its sequence number and time, marking which were applied and which ignored or refused.
- **Results:**
  - demand: students who requested, reserved and paid, and the request-to-paid gap;
  - money: gross captured, refunded, net charged;
  - pickup: bags collected so far.

  All labelled simulated.

Captions pause the story at key moments:
- the kitchen reading the request count;
- the offer arriving;
- Meera seeing her slot before paying;
- the minimum paid and the ticket;
- the 5 PM close;
- the drop;
- her reminder;
- her collection.

## The runs and the numbers I'll check (default offer: ₹89, minimum 20)

| Run | Script | Must show |
|---|---|---|
| **Meera's story** (video) | 9:00 AM requests open. By 11:30, 22 students have requested litti chokha, Meera at 9:30. 11:55 the kitchen reads the counts; noon it posts the offer and requesters are notified. Through the afternoon, 13 students reserve 18 portions (5 × 2, 8 × 1); 11 of them had requested. 4:40 PM Meera sees "2 × ₹89 = ₹178 · 8:15 PM at Main Gate · 12-minute walk · leave by 8:03" and approves → 20 held → all captured | One ticket at 20. 14 bags at 5 PM; Meera's is #14 in the 8:15 slot. Drop at 7:55, handover to Ravi, reminder at 8:03, collection at 8:15, a repeat scan shows her original time. Demand: 22 requested, 14 paid (12 of them requesters), a gap of 10 requesters who didn't pay. Money: ₹1,780 captured, ₹0 refunded |
| **Alternate ending** (video) | Same morning. 12 students reserve 17 portions; Meera adds 2 → 19 held | At 5 PM every hold is released; ₹0 captured; no ticket; every student sees "didn't reach 20" |
| **Payment check 1** | As Meera's story, but one one-portion buyer's capture fails → 19 paid. 4:52 PM a new student reserves 1 → charged → 20 → ticket. Then Replay payment | One ticket, no second charge, the duplicate logged as ignored. The failed buyer sees Payment failed. The new student gets the slot the failed buyer freed |
| **Payment check 2** | Payment check 1 without the 4:52 student | At 5 PM: refund 19 × ₹89 = ₹1,691. Gross ₹1,691, refunded ₹1,691, net ₹0, no ticket |

The request counts (22, 9, 6) are sample numbers, labelled simulated like everything else.

**With a different quote:** if the kitchen form says minimum 16 at ₹95, the runs rebuild around it. Meera's story then fills at 16, the alternate ending stops at 15, and the money lines use ₹95.

## Tests (test/batch.test.js)

Every row above becomes a test with the default offer, plus:
- the runs rebuilt for minimum 16 at ₹95 hit 16 and 15 portions and the right totals;
- requests: one per student per dish; they hold no capacity; demand counts and the gap are right;
- the slot shown before approval is the slot reserved; if the last place in that slot goes first, approval is refused and the new slot shown;
- cancelling, a failed capture, release and refund each free the slot, and a later student can take it;
- a reservation at exactly 5:00 PM is refused, and one at 4:59:59 is accepted;
- one student reaching 4 portions across repeat requests, with the same bag and slot, and a 5th portion refused;
- a request for 2 when 1 is left is refused, not reduced;
- two students racing from 29/30: the earlier sequence number wins and the other sees Sold out;
- 30 one-portion buyers all get a valid slot (8 + 8 + 8 + 6);
- the offer checks: minimum 0, maximum below minimum, too few slots;
- cancelling before capture works; cancelling after capture is refused;
- a wrong PIN leaves the bag pending; a repeat scan returns the first time; a PIN before the drop is refused;
- at 9 PM only outstanding bags become Not collected;
- the 8:00-slot buyer with a 12-minute walk gets a 7:48 reminder;
- a repeated event ID is applied once;
- the same event log in shuffled order gives the same result;
- jumping the clock forward applies each scheduled moment once;
- saving and restoring mid-run gives the same state.

## Order of work

1. **Baseline.** Run the current tests and record the count (37 expected).
2. **Rules:** `public/js/batch.js` (requests, offer, checks, ledger, slots, payments, ticket, bags, collection, saving, story scripts built from the offer).
3. **Tests:** `test/batch.test.js`, until all pass.
4. **Screens:** `public/js/batch-view.js` (the three phones, panel controls, event log, results).
5. **Wiring:**
   - `public/js/main.js`: scenario, 9 AM clock, actions, story autopilot, captions, saving;
   - `public/js/panel.js`: third Story button;
   - `public/index.html` and `public/css/app.css`: phone labels and styles.
6. **Browser checks:**
   - all four runs, and a run with a different minimum and price;
   - each story control;
   - a refresh mid-run and a jump forward;
   - the layout at 1366 px;
   - no console errors.
7. **Regression.** Run the full test suite, then replay by hand the one-order late and early cases and the roommate "Second bag delayed" timeout.
8. **Docs.** Add a README section (video script, rules, pilot questions including the review's kitchen questions, business case caveats). Update WORK-SUMMARY.md with the measured test results.

Nothing is committed or pushed unless you ask.

## Pilot questions for the README

**For the kitchen:**
- "At ₹89, would you cook this for 12 students? For 20? What changes for you?"
- Their smallest batch and why.
- Packed price, capacity, transport runs and packing cost.

**For the hostel:**
- Count students who request the dish, then who reserve after seeing the price, who pay, and who collect.
- Ask what each would have eaten or ordered otherwise.

**In the pitch:**
- Use the kitchen's actual quote and reason, not the simulated counter.
- ₹1,780 is illustrative spend at the default offer, not new demand.

## My interpretations

1. **Charging after the first capture.** Once capture has started, new reservations are charged at once, even before the ticket exists. That's what payment check 1 needs: the 4:52 student is charged straight away.
2. **Request timing.** Requests happen on Sunday morning, so the demo stays on one day. A real kitchen might want them a day earlier; the plan can move them if you prefer.
3. **Request board dishes.** Three seeded dishes; students can't type in new ones in the demo.
4. **Failure markers.** "Fail next capture" is stored in the event log as a marker, so a replay or refresh fails the same payment again.
5. **Names.** The attendant is **Ravi**, the 8:00-slot student is **Aisha**, and other students get plain demo names and a hostel (A or B) for their walk.
6. **"Sunday".** A label only; the demo clock uses today's date. The 10 PM rider rule isn't involved, since the drop is at 7:55.
7. **Uncollected bags.** No refund at 9 PM, as your spec says.

## Not included

- Real payments: holds, captures, releases and refunds are simulated.
- Live mode: Swiggy's MCP tools can't post a batch offer or collect dish requests, so this stays a Sample-data story.
- Any change to the deck.
