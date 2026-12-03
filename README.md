# Campus Night Mode

A prototype for **Swiggy Food for Thought 2.0** ("What should Swiggy build next for India's college students?").

**The problem.** Our campus stops admitting riders at 10 PM. A student who orders at 9:40 PM expecting hostel delivery can end up collecting at the main gate because the kitchen ran late. Night Mode explains that possibility before payment, then helps the student and the rider meet at the gate without extra waiting.

**The idea.** Night Mode adds two features to the Swiggy app:

1. **Cutoff warning at checkout.** For a 10 PM cutoff, checkout warns when the rider's estimated gate arrival is 9:50 PM or later, or when the arrival range overlaps that window. It explains the rule, names the gate and shows the walk from the selected hostel. The student can confirm Main Gate pickup before paying. Once confirmed, the pickup point is **locked** on both phones.
2. **Timed walking reminder.** Leave time = the rider's estimated gate arrival − the student's walk. It's recalculated whenever the ETA changes. If there's no ETA, the meeting point stays visible and no timed prompt goes out until a fresh estimate arrives. Both phones show the same landmark and a matching **badge** (for example "Blue triangle · 27") so the pair can find each other at a busy booth.

**A second scenario: roommate pickup.** When two roommates each have a prepaid bag due at the same gate within five minutes of each other, one of them can offer to bring the other's bag back. The owner approves that one order, the offer is capped at five minutes after the collector's rider arrives, and the second bag needs its own single-use PIN. It's a separate Sample-data scenario; the pitch still leads with the individual gate pickup above. See [Roommate pickup](#roommate-pickup-second-scenario).

**A third scenario: Campus Menu by Request.** Students ask for a Sunday dish for free. A kitchen answers the top request with a price, a minimum batch and its reason for that minimum. Students reserve portions for a pickup slot they see before paying. Nothing is charged until the minimum is reached; then everyone is charged at once and the kitchen gets one prep ticket. In the evening the batch goes to the gate, where Night Mode's walking reminder, landmark and badge take over. It's also Sample data only, with simulated payments. See [Campus Menu by Request](#campus-menu-by-request-third-scenario).

> Not an official Swiggy app. The competition rules say prototypes and materials may not be published or shared publicly without Swiggy's approval. Keep this repository and the demo video private until then.

## Run it

You need Node.js 20 or newer (tested on Node 26).

```powershell
npm install
```

```powershell
npm start
```

Then open http://localhost:3000. Campus setup is at http://localhost:3000/setup.

If port 3000 is busy, choose another port. In PowerShell:

```powershell
$env:PORT=3001; npm start
```

In bash: `PORT=3001 npm start`.

Run the tests with `npm test` (61 tests: the warning window, leave plan, badges, ETA parsing, campus validation, the simulated one-order story, roommate pickup and Menu by Request).

## What's on screen

- **Left panel:** the demo clock, controls, a schematic campus map, and a results table that collects each finished run.
- **Student phone:** a Swiggy-style ordering flow with Night Mode. The label above it says whether Night Mode is on or off.
- **Rider phone:** a mock of what the rider would see. Swiggy's rider app isn't available through MCP, so this screen is always simulated.

At the top, **Sample data / Live Swiggy** switches between the built-in story and real Swiggy data. In Sample data, **Story: One order / Roommate / Menu by request** at the top of the controls switches scenario. Roommate pickup shows three phones (collector, bag owner, riders), and Menu by Request shows three (student, kitchen, gate). Three phones fit beside the panel from about 1366 px wide; on narrower screens the panel moves above them.

Controls in Sample mode:

| Control | Options |
|---|---|
| Night Mode | **On**, or **Off** (today's app: no warning, no badge, no reminder) |
| Walking reminder | **Timed**, or **Usual** (the same landmark and badge, but no timed prompt: the pilot's comparison group) |
| Kitchen update | **Runs late** (+11 min), **Finishes early** (−6 min), **No change**, or **ETA drops out for 5 min** (then +6 min) |

## Demo video script (Sample data): one order, two outcomes

At 9:40 PM a Hostel B student orders. The rider's estimated gate arrival is 9:54 PM and the walk is 12 minutes. Leave **Pause at key moments** ticked. The demo stops at each moment with a caption; **Continue** (or the Space bar) moves on. Speed 20× works well for recording.

**Both runs start the same way**

1. Night Mode **On**, Walking reminder **Timed**. Press **▶ Play the 9:40 PM story**.
2. 9:39, checkout: "Your rider may not be able to come in". The card shows the rule, the rider at Main Gate around 9:54 PM (9:50–9:58), the 12-minute walk and the meeting point. **Place order** stays disabled until the student ticks **Collect at Main Gate · Security booth**.
3. 9:40, order placed. Both phones show **Pickup locked** and the badge **Blue triangle · 27**. The plan is to leave at 9:42 PM.

**Outcome 1: the kitchen runs late** (Kitchen update: *Runs late*)

4. 9:41, the gate ETA changes to 10:05. The student sees **Plan to leave at 9:53 PM**, and the rider sees "Student will be reminded at 9:53 PM".
5. 9:53, **Leave now**. The rider's phone shows "Student notified 9:53 PM". The student taps **I'm on my way**.
6. 10:05, they find each other at the booth by the matching badge. **0 min** waiting on either side, **0 calls**. The badge is retired.

**Outcome 2: the kitchen finishes early** (Kitchen update: *Finishes early*)

4. 9:41, the gate ETA moves up to 9:48. The 9:42 leave time has passed, so the student is prompted **at once**: "you'll reach Main Gate about 9:53 PM. Your rider will see that and wait at the gate." The student leaves at 9:41.
5. 9:48, the rider arrives early but stays at the gate, because the pickup is locked. Their phone shows "Student on the way · reaches the gate ~9:53 PM · 5 min until they arrive", so the gap is visible before anyone calls.
6. 9:53, handover. The rider waited **5 min**, the student **0**, **0 calls**.

**Optional extras**

- **Today's app:** Night Mode **Off**, Kitchen *Runs late*. Checkout says nothing about the gate. At 10:05 the rider can't come in and calls at 10:05, 10:10 and 10:15. The handover is at 10:18, and the done screen notes that the student expected hostel delivery.
- **No ETA:** Kitchen *ETA drops out*. From 9:41 to 9:46 the student sees "Waiting for a fresh ETA" with the meeting point. At 9:46 a fresh estimate (10:00 PM) sets the reminder for 9:48.
- **Campus setup:** change the warning lead or the cutoff to show it adapts to any campus.

What the simulation gives for the default campus (also checked by `npm test`):

| Scenario | Rider waited | Student waited | Calls |
|---|---|---|---|
| Night Mode on, kitchen late, student leaves at the 9:53 prompt | 0 min | 0 min | 0 |
| Night Mode on, kitchen early, student leaves at the 9:41 prompt | 5 min | 0 min | 0 |
| Night Mode on, prompt ignored until the rider calls | 13 min | 0 min | 1 |
| Night Mode off, kitchen late (unexpected gate pickup) | 13 min | 0 min | 3 |
| Night Mode off, kitchen early | delivered to the door at 9:50 | | 0 |

These numbers come from **placeholder timings**, not measurements (see below). Don't quote them in the deck as findings. Replace them with what you measure.

## Decisions at the gate

| Situation | What the prototype does |
|---|---|
| Security needs riders back outside by 10 PM | The 10-minute warning lead is a first allowance for the trip from the gate to the hostel, the handoff and the return. Confirm with security whether 10 PM governs entry or exit, and time the full trip. If riders need 15 minutes, set the lead to 15 in Campus setup (warning from 9:45 PM). Tick **Security has confirmed** to make checkout say so. |
| Kitchen finishes early | The pickup stays locked on both phones. The earlier ETA updates the reminder; if the leave time has already passed, the student is prompted at once. After **I'm on my way**, the rider sees the student's realistic arrival time. |
| Kitchen runs late | If the student is still in the hostel, the new leave time is shown and the reminder rescheduled. If they've already set off, the revised rider ETA is shown and their "on my way" status stays. |
| Several riders at the security booth | Both phones show a matching high-contrast badge: a coloured shape with a number and a written label, such as "Blue triangle · 27". Pickups waiting at the same gate get distinct badges, and each badge is retired at handoff. The badge helps them find each other; it doesn't replace Swiggy's usual delivery check. |

## Roommate pickup (second scenario)

Rohan and Kabir share a room in Hostel B, a 12-minute walk from Main Gate. They order separately and both prepay, with Main Gate pickup confirmed. Rohan's rider is due at the gate at 10:05 PM and Kabir's at 10:07 PM.

**How it works**

- **Collector (Rohan's phone).** Rohan taps **I'm heading to the gate**, then either **Just my bag** or **Offer to pick up one more bag**. The offer shows the gate, the five-minute cap and the selected roommate. Once the roommate approves, it shows the second bag's badge and a single-use four-digit pass PIN.
- **Owner (Kabir's phone).** Kabir sees Rohan's name, the gate and the projected handoff times, then picks **Approve for this order** or **Collect myself**. Kabir can withdraw until the bag is handed over. After pickup the phone shows "Collected at Main Gate by Rohan", then "On the way to Hostel B · about 12 min". Only Kabir's **Received at hostel** tap completes the handoff.
- **Riders (mock).** One tab per rider. While a pass is active the rider sees **Approved collector · Rohan** with the bag's badge, and types the PIN Rohan shows on a keypad. If one rider carries both bags, one card lists "2 bags · 1 collector", with a separate PIN and confirmation for each bag. The rider's simulated timer stops at the gate after their last handoff.

**Rules**

| Rule | What the prototype does |
|---|---|
| Eligibility | Both orders prepaid, same gate and hostel, both with a current gate ETA. Roommate only by default. **Wing matching** (opt-in, in the panel) also allows verified members of the same wing, modelled with seeded profiles: Dev (same wing, verified) qualifies; Arjun (other wing) and Sam (unverified) never do. Membership only makes an invitation possible; both people still agree to each pickup. One extra bag and one active collector per order |
| Offer window | Offered when the second bag's ETA is between the collector's rider ETA and 5 minutes later, inclusive. Checked again when the owner approves. Once approved, the owner's own walking reminder is on hold |
| Five-minute cap | Before the collector's rider arrives, the deadline is that rider's current ETA + 5 (provisional). At arrival it's fixed at arrival + 5. The pair is undone at once if the second bag's ETA moves past the deadline. If the ETA disappears, the fixed timer keeps running, and an unredeemed pass expires at the deadline. A pickup confirmed exactly at the deadline counts |
| After unpairing | Only the unredeemed pass is cancelled and the approved-collector banner disappears. The collector is told they can head back once they have their own bag. The owner's reminder comes back from their own walk and the latest ETA: at once if the leave time has passed, or when a fresh ETA arrives if there's none. A new match needs new consent and gets a new PIN. A bag already collected stays with its recorded collector |
| Confirmation | Order, assigned rider, approved collector (at the gate), PIN and active status are checked together, and a pass is used once. A wrong, expired, cancelled or reused PIN leaves the bag pending or with its last confirmed holder |
| Saved session | The session is saved in this browser and replayed from its events, so repeat taps and page refreshes keep every outcome and can't revive a pass. **Reset**, or changing Run, Payment or Wing matching, starts a new session |

**Demo runs** (panel: **Run**, then **▶ Play**; Speed 20× and **Pause at key moments** work well)

| Run | What happens | Gate trips (solo) | Collector's extra wait | Rider waits |
|---|---|---|---|---|
| Both bags on time | 9:53 Rohan leaves and offers; 9:54 Kabir approves. 10:05 Rider 1 checks Rohan's own PIN and leaves. 10:07 Rider 2 enters the pass PIN. Rohan walks back; Kabir taps Received at 10:19 | 1 (2) | 2 min | 0 / 0 |
| Second bag delayed | Same start. At 10:06 Kabir's ETA moves to 10:20, past the 10:10 cap, so the pair is undone and Rohan heads back. Kabir is reminded at 10:08 and collects with Kabir's own PIN at 10:20 | 2 (2) | 0 | 0 / 0 |
| One rider, both bags | One rider brings both bags at 10:05. Confirming Rohan's bag leaves Kabir's pending until its own PIN | 1 (2) | under 1 min | 0 |

Try by hand too: **Collect myself**, **Withdraw**, **Cancel offer**, a wrong or old PIN on the rider keypad, **Payment: cash on delivery** (no offer is possible), and **Wing matching**. The panel's "Who Rohan can invite" table shows each profile and why they can or can't be invited.

The waits are **simulated with placeholder timings**. They are not findings.

## Campus Menu by Request (third scenario)

A kitchen cooks a Sunday dish only if enough portions are prepaid by a deadline. The default offer is litti chokha at ₹89 all-in: a minimum of 20 portions, a maximum of 30, up to 4 per student, reservations until 5 PM and four pickup slots at Main Gate from 8 PM. Everything is **simulated**: the sample students, the request counts, and every hold, payment and refund. It's Sample data only, because Swiggy's MCP tools can't post a batch offer or collect dish requests.

**The phones**

- **Student (Meera, Hostel B, 12-minute walk; a tab switches to Aisha).**
  - Morning: a free request board (litti chokha, chole bhature, veg biryani) with how many students asked.
  - Afternoon: "Your request is on", then the offer card with the kitchen's reason for its minimum and the progress toward it. Choosing a quantity opens **Before you approve**: the total, the pickup slot at the gate, the walk, the leave-by time and the cancellation terms, then **Approve simulated hold**.
  - Her status follows: "Hold ₹178", "₹178 paid · 1 more portion needed by 5:00 PM. If the batch expires, we'll refund ₹178.", Confirmed, Released, Refunded or Payment failed.
  - Evening: plan to leave / Leave now, the bag number, badge and bag PIN, then the collection time.
- **Kitchen (mock).**
  - Request counts per dish, and the offer form: dish, portion, price, minimum, maximum, per student, close time, first slot, slots and "why this minimum". The form checks the quote before posting.
  - After posting: students who asked, students reserving, portions held and paid, the one prep ticket, then the packing list by slot. If the batch expires, it shows "No prep ticket".
- **Gate (mock).** The rider app until the batch arrives at 7:55, with **Hand over N bags to Ravi**. After the handover the same phone becomes Ravi's attendant app: a keypad for one bag at a time, and every bag by slot with its collection time. Rider time and attendant time are shown separately.
- **Panel.**
  - **Run**, **▶ Play**, and **Jump to**: 11:55 AM, 4:39 PM, 5:00 PM, 7:45 PM, 9:00 PM. Jumps go forward only.
  - Test controls: **Fail next capture**, **Replay last payment**, **Add one reservation**, **Race for the last portion**.
  - An event log (#n is the order an action was recorded in; refused and ignored events are marked).
  - Results: demand, money and pickup.

**Rules**

| Rule | What the prototype does |
|---|---|
| Requests | One per student per dish, free, accepted until the offer is posted. A request holds nothing |
| Capacity | Held and paid portions count against the maximum and against the per-student limit, across repeat reservations. A reservation that doesn't fit is refused in full with the reason ("Only 1 portion left"), never cut down |
| Slots | 15 minutes apart, 8 bags each. The student sees the slot before approving, and it's reserved at approval. If the slot filled in the meantime, approval is refused and the next free slot is shown. More portions go in the same bag and slot. Cancelled, failed, released and refunded reservations free their place |
| Payment | Nothing is charged until held + paid portions first reach the minimum. Then every hold is charged at once, and later reservations are charged straight away. A failed charge frees its portions. Cancelling is possible only before payments are taken |
| Prep ticket | One per batch, issued when paid portions reach the minimum. Later payments update the same ticket. A replayed payment is ignored |
| Close | Reservations are accepted strictly before the deadline: 4:59:59 PM yes, 5:00:00 PM no. If the minimum is reached, the ticket freezes and each buyer gets one bag, labelled by slot, with its own PIN and badge. If not, holds are released and payments refunded |
| Gate | The batch reaches the gate 5 minutes before the first slot. A bag PIN works only after the rider hands the bags to the attendant. A wrong PIN keeps the bag; a repeat scan shows the first collection time. At 9 PM (15 minutes after the last slot starts), bags still waiting are marked Not collected, with no automatic refund |
| Walking reminder | Slot time − the walk from the student's hostel, using Night Mode's leave-time rule |
| Saved session | The quote, the event log and the clock are saved in this browser and replayed. A refresh or a jump forward applies each scheduled moment once, and can't charge twice or bring back a released hold |

**Demo runs** (panel: **Run**, then **▶ Play**; default quote, 20× speed and **Pause at key moments** work well)

| Run | What happens | Result |
|---|---|---|
| Meera's story (the video) | 9:30 AM Meera asks for litti chokha. At 11:55 the kitchen reads the board: 22 for litti chokha, 9 for chole bhature, 6 for veg biryani. At noon it posts the offer. 13 students reserve 18 portions. At 4:39 Meera sees "2 × ₹89 = ₹178 · 8:15 PM at Main Gate · 12-minute walk · leave by 8:03 PM", and approves at 4:40: 20 reached, everyone charged, one prep ticket. 5 PM: 14 bags. 7:48 Aisha's reminder (8:00 slot), 7:55 the batch reaches the gate, 7:57 handover to Ravi, 8:03 Meera's reminder, 8:15 bag #14 collected, 8:16 a repeat scan is refused | ₹1,780 captured, ₹0 refunded. Demand: 22 asked, 14 paid (12 had asked, 2 hadn't), 10 who asked didn't pay. At 9 PM, 13 of 14 bags collected |
| Alternate ending: one short | 12 students reserve 17; Meera's 2 make 19 | 5 PM: every hold released, ₹0 charged, no ticket |
| Check: a capture fails, the gap fills | 4:40 Kavya's card fails, leaving 19 paid; Meera sees "₹178 paid · 1 more portion needed by 5:00 PM". 4:52 Manav reserves 1 and is charged at once: 20, ticket. 4:53 his payment is replayed | One ticket, ₹1,780, the replay logged as ignored |
| Check: a capture fails, the gap stays | As above, without Manav | ₹1,691 captured, ₹1,691 refunded, ₹0 net |

**Your own quote.** Type a real kitchen's quote into the kitchen form (say 16 portions at ₹95), and every run rebuilds around it: Meera's story fills at 16 (₹1,520 captured) and the alternate ending stops at 15. The scripted runs need a minimum from 3 to 32, at least 2 per student and a close at 1 PM or later; the panel says when a quote doesn't fit.

Try by hand too: request a dish, post your own offer, reserve and cancel before 20, the four test controls, a jump to 5:00 PM, the handover, a wrong PIN, and a page refresh.

**Pilot questions**

- **For the kitchen:** "At ₹89, would you cook this for 12 students? For 20? What changes for you?" Their smallest batch and why; packed price, capacity, transport runs and packing cost.
- **For the hostel:** count students who request the dish, who reserve after seeing the price, who pay, and who collect. Ask what each would have eaten or ordered otherwise.
- **In the pitch:** use the kitchen's actual quote and reason, not the defaults. ₹1,780 is illustrative spend at the default offer, not new demand, and the request counts are sample numbers.

## What's simulated and what's real

| | Sample data | Live Swiggy |
|---|---|---|
| Restaurants and menus | Six made-up restaurants | Real, from Swiggy |
| The order | Simulated | One you place yourself in the Swiggy app |
| ETA | From the simulation (kitchen update) | Swiggy's tracking ETA |
| Walking reminder | Simulated | Computed from Swiggy's ETA |
| Badge | Assigned against two other pickups at the booth | Assigned from the order id |
| Rider phone | Mock | Mock (shows what the rider would see) |
| Results | Results table | Field test log you copy into a sheet |

The rider's gate ETA is Swiggy's door ETA − the rider's time from the gate to a hostel (Campus setup). The leave time is that gate ETA − the student's walk.

## Live Swiggy mode

Live mode connects to Swiggy's MCP server (`https://mcp.swiggy.com/food`) through the local server, since Swiggy's server can't be called from the browser directly.

1. Click **Live Swiggy**, then **Connect Swiggy**. A Swiggy sign-in page opens in a new tab.
2. Sign in there. The prototype notices within a few seconds and loads your saved addresses (phone numbers are never shown).
3. Search restaurants as usual. Checkout here shows the Night Mode warning and records whether it was shown, but never orders: place the real order **in the Swiggy app**.
4. To track it, tap **Continue: track my Swiggy order** (or **Already ordered in the Swiggy app? Track it here**) and pick the order. Night Mode then reads Swiggy's ETA and times the reminder.

What it can and can't do:

- **Read-only.** Only five tools are allowed: `get_addresses`, `search_restaurants`, `get_restaurant_menu`, `track_food_order` and `get_food_delivery_status`. Everything else is blocked (see `READ_ONLY_TOOLS` in `lib/swiggy-live.js`). The prototype never builds carts, places orders or pays.
- **Sign-in may fail.** Connecting registers this prototype with Swiggy's sign-in server as a new app. Swiggy may not accept it until they approve access, so ask Swiggy or the organisers for MCP access if it fails. Until then, use Sample data for the video.
- **Not yet tested end to end.** Live mode has never been connected to a real Swiggy account. The tracking and field-log screens have been checked only with a made-up order.
- **Nothing is stored.** Sign-in tokens stay in the server's memory. Restarting the server signs you out.
- **This computer only.** The server listens on 127.0.0.1, rejects requests with a different Host header, and requires an extra header on every change, so other websites can't drive it.
- To point it at another Swiggy endpoint (for example, a staging server Swiggy gives you), set `SWIGGY_MCP_FOOD_URL` before `npm start`.

The prototype checks Swiggy's delivery status at the interval Swiggy suggests, and never more often than every 10 seconds. If that isn't available, it falls back to order tracking every 15 seconds.

## Campus pilot

Start with **one hostel and one gate**. Before the first test:

1. Check the current Swiggy checkout and tracking screens, so you know what students see today.
2. Confirm the rule with security: does 10 PM govern entry or exit? Time a rider's full trip (gate → hostel → handoff → gate) and set the warning lead in **Campus setup**.
3. Time the walk from the hostel to the gate and enter it in Campus setup.

Use anonymous observation numbers, not names or phone numbers. Every result below is a measure to collect; there are no results yet.

**Checkout warning test.** Recruit buyers paying between 9:30 and 9:55 PM, including hostel deliveries. Right after payment, record where they expect to collect the order; at delivery, record where they actually collected it. Run a baseline first (ordinary checkout, Night Mode off), then the warning on comparable orders. Also record how many saw the warning and left checkout (a tally in the sheet).

**Reminder test.** For confirmed gate pickups after 10 PM, flip a coin before each order: **usual pickup** or **timed reminder** (Live mode has a **Flip a coin** button). Both groups use the same landmark and badge. Record rider arrival, student departure, student arrival, handoff time and coordination calls. In the reminder group, also save the prompt time, the gate ETA used and the walking-time estimate; the prototype saves these automatically when the prompt goes out. Mark missing observations explicitly.

**Field test log (Live mode).** On the student phone during a real order:

- **Expected pickup**: ask right after payment (Hostel / Gate / No answer).
- **Now** buttons for rider at the gate, student left the hostel, student at the gate, and handoff (the handoff ends the log).
- **Actual pickup** (Hostel / Gate).
- Two call counters: **calls about when to meet** and **calls to find each other**.

Then **Copy as a spreadsheet row** and paste it into your team's sheet. Anything not recorded is copied as `missing`. Columns:

| Date | Order | Checkout | Group | Hostel | Expected pickup | Actual pickup | Walk estimate (min) | Prompt time | Gate ETA at prompt | Rider at gate | Student left | Student at gate | Handoff | Rider wait (min) | Student wait (min) | Timing calls | Finding calls |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|

**Pilot measures**

| Measure | Calculation |
|---|---|
| Expected hostel delivery | Buyers expecting hostel delivery ÷ surveyed buyers in the 9:30–9:55 window who answered |
| Unexpected gate pickup | Buyers who expected the hostel and collected at the gate ÷ buyers with both locations recorded. Compare ordinary checkout with the warning; report counts with percentages |
| Rider wait, student wait | Handoff time − each person's arrival time. Report medians per assigned group, including students who left late |
| Gate ETA error | Actual rider arrival − the gate ETA saved at prompt time (positive means late). Compare with departure delay and the actual walk |
| Reminder adherence | Students who started walking 0–2 min after the prompt ÷ students who got it and whose departure is known. Report missing and already-walking cases separately |
| Coordination calls | Calls per order about when or where to meet, noting whether each was about timing or finding the person |

**Roommate pickup research (if you pilot it)**

- At the gate, ask each student whether they last collected an order for a roommate, someone in the same wing, someone elsewhere in the hostel, or nobody.
- Count eligible overlapping prepaid pickups (same gate and hostel, due within 5 minutes) per 100 gate orders, under each circle rule: roommate only, and same wing.
- Track invitations accepted, completed shared pickups, unpairings, individual trips avoided, the collector's extra wait, and each rider's wait.
- A floor of 50 students is only a potential pool. Report what you actually count.

**Business impact: two hypotheses to test with Swiggy**

1. **Batch 2–3 orders at one gate.** Pilot pairs first. Compare rider minutes per delivered order, the last student's wait and on-time handoffs. Try three orders only if pairs keep service quality. Roommate pickup is the student side of the same idea: one trip to the gate for two bags.
2. **Improve late-night rider acceptance.** Interview riders about offers they declined. In a dispatch trial, show "Main Gate pickup confirmed" on eligible offers and "Student notified" only after the notification is sent (the mock rider screen shows both tags). Compare accepted offers and completed deliveries per eligible offer after 9:30 PM.

The campus team can measure handoffs and interview riders. Acceptance, fulfilment and batching estimates need Swiggy's offer and trip records.

## Placeholder timings to replace

Every simulated number comes from these. Change them once you have field data.

- `public/js/sim.js`, `SIM` and `KITCHEN`:

  | Setting | Value | What it means |
  |---|---|---|
  | `etaUpdateMin` | 1 | How long after the order the kitchen update reaches the app |
  | `rideMin` | 6 | Rider's ride from the restaurant to the gate |
  | `callEveryMin` | 5 | How often a waiting rider calls again |
  | `answerMin` | 1 | How long a student takes to set off after the first call |
  | `KITCHEN.*.shiftMin` | +11, −6, 0, +6 | How far the kitchen update moves the gate ETA |

- **Campus setup** (saved to `data/campus.json`): a 10-minute warning lead, walks of 8 and 12 min for Hostels A and B, and 2 min for the rider from the gate to a hostel.
- The story restaurant (Night Owl Biryani) takes 12–20 minutes, 16 typical, so a 9:40 PM order reaches the gate at 9:54.
- `public/js/roommate.js`, `buildScenario`: the roommate riders are due at 10:05 and 10:07 PM (10:20 in the delayed run), and the scenario uses Hostel B's walk. The 5-minute cap (`CAP_MIN`) is a design choice to test, not a measurement.
- `public/js/batch.js`: `DEFAULT_QUOTE` (₹89, 20 to 30, by 5 PM, slots from 8 PM) stands in until a kitchen quotes. `BAGS_PER_SLOT` (8), `SLOT_GAP_MIN` (15), `DROP_BEFORE_MIN` (5) and `CLOSE_AFTER_MIN` (15) are design choices. The request counts (22, 9, 6) and the scripted reservations are sample numbers.

## Files

```
server.js               Local web server: campus settings, Swiggy sign-in, read-only Swiggy proxy
lib/campus.js           Default campus and validation of Campus setup
lib/swiggy-live.js      Swiggy MCP client: OAuth sign-in, read-only tool allowlist
public/index.html       The demo page (panel, student phone, middle phone for roommate or kitchen, rider phone)
public/setup.html       Campus setup page
public/css/app.css      All styling
public/js/main.js       App state, demo clock loop, story autopilot, Live polling, field log
public/js/student.js    Student phone screens (home, menu, checkout, tracking, done)
public/js/rider.js      Mock rider screen
public/js/panel.js      Left panel: clock, controls, map, results
public/js/map.js        Schematic campus map
public/js/sim.js        Simulation of one order and the kitchen update (placeholder timings)
public/js/roommate.js   Roommate pickup rules: eligibility, offer window, five-minute cap, passes, PINs, saved session
public/js/roommate-view.js  Collector, owner and rider screens and panel cards for roommate pickup
public/js/batch.js      Menu by Request rules: requests, quote checks, reservations, slots, payments, ticket, bags, PINs, scripted runs, saved session
public/js/batch-view.js Student, kitchen and gate screens and panel cards for Menu by Request
public/js/nightmode.js  Gate rule, last entry, arrival windows, leave plan, badges, ETA text parsing
public/js/normalize.js  Turns Swiggy MCP replies into the shapes the UI uses
public/js/data-sample.js  Made-up restaurants and menus for Sample data
public/js/data-live.js  Browser calls to the local server
public/js/setup.js      Campus setup form and checkout preview
public/js/clock.js      Demo clock (play, pause, speed) and real clock
public/js/time.js       Time formatting helpers
public/js/ui.js         Small HTML helpers, including the badge chip
test/                   node --test suites
```
