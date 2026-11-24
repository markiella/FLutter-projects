# BiliRoute — Panel Revisions: Compliance

Responses to the comments of the panel at the final oral defense, with what was changed and the evidence.
Branch `panel-revisions`.

## 1. "Fix the route line to your system for routing areas of destination points"

### What was wrong

The line the app draws on the map did not always follow the real way to a destination. For island destinations
such as Higatangan, it drew a single straight dashed line from the tourist's location across land and sea, instead
of the road to the port, the boat route across the water, and the island. After a first fix for that, a second
problem showed: the app decided a destination "needs a boat" whenever any stored route to it included a boat — and
almost every mainland destination has a route that starts on Maripipi. As a result, mainland trips (for example
Naval to Agta Beach Resort) were drawn through Maripipi and across the sea, although they are reachable by road.
Testing on a phone also found four smaller map errors that could stop a route from being drawn or show a wrong
message (closing the map crashed, a selection could be cancelled before its route appeared, pins could crash while
loading, and island routes said "You are at null").

### What changed

- Every destination and starting point now records the island it stands on: Biliran Mainland, Maripipi,
  Higatangan or Sambawan. The 155 existing records were filled in from their map positions, with a backup taken
  first; the Tourism Office can correct an island in the admin forms, and the Data health page lists any record
  without one.
- A boat is suggested only when the tourist and the destination are on different islands. The tourist's island
  comes from their GPS position; without GPS the app never guesses it.
- For a trip that needs a boat, the boat part comes only from routes that start on the tourist's own island.
- The map draws island trips as the road to the departure port, then the sea lane traced by the Tourism Office in
  the admin, then the island. Ports without a pin of their own are placed where their traced lane ends.
- Mainland trips are drawn on the real roads only, with no sea segment.
- The route never depends on whether the destination's card fits on the screen: if the pin is off-screen, only the
  card is hidden. "Start Navigation" from Plan a trip always draws the route and frames the whole of it.
- Closing and reopening the map, selecting a place while the pins are still loading, and pressing back with a
  place selected all work without errors. Island routes now say "Go to Naval Port (solid line), then take the boat
  to Higatangan Island (dashed line)."
- Automated checks were added: a server check that no mainland destination is ever told it needs a boat
  (`npm run check:sea`, 0 wrong answers out of 84 published destinations), and on-device tests of the drawn routes
  (below).

Commits: `6129847` (island field and backfill), `9dca0de` (server: boat only between islands), `e6ff74f` (admin
forms), `948b2b6` (app: port route only when a boat is needed), `485db2b`, `118c069`, `96905e8`, `3026e07` (map
errors B-36 to B-39), with the earlier island-route fixes `c32581e` and `286acb3`. Details: `AUDIT.md`, findings
B-36 to B-39, B-41 and B-42.

### Evidence

On-device end-to-end test run, 2026-11-22, on an Android phone against the live data (fake GPS at the Naval Bus/Van
Terminal, or at the Kawayan Terminal for Sambawan). A case passes only when the drawn route has no straight line
where a road or traced lane exists, a mainland trip has no sea segment and no point on Maripipi, an island trip
starts on the road and follows the traced lane (lane points in order within 5 m), and no error occurs while it runs.
All 19 cases passed on the first attempt.

| Case | Mode | Result | How the route was chosen |
|---|---|---|---|
| Agta Beach Resort | Personal | PASS | drive on the roads (OSRM) |
| Backyard Brews Cafe (Eat) | Personal | PASS | drive on the roads (OSRM) |
| A.R Hotel (Stay) | Personal | PASS | drive on the roads (OSRM) |
| Higatangan Island | Personal | PASS | road to Naval Port, lane to Higatangan Port (Mabini) |
| Sambawan Island | Personal | PASS | road to Kawayan Port, lane to Sambawan Island |
| Location off → Agta Beach Resort | Personal | PASS | no route without GPS, no error |
| Agta Beach Resort | Commute | PASS | road network, boarding at Talahid Junction 1 |
| Backyard Brews Cafe (Eat) | Commute | PASS | road network, boarding at Bus/Van Terminal |
| A.R Hotel (Stay) | Commute | PASS | road network, boarding at Bus/Van Terminal |
| Higatangan Island | Commute | PASS | road to Naval Port, lane to Higatangan Port (Mabini) |
| Sambawan Island | Commute | PASS | road to Kawayan Port, lane to Sambawan Island |
| Location off → Agta Beach Resort | Commute | PASS | no route without GPS, no error |
| Higatangan right after another route moved the camera away | Personal | PASS | road to Naval Port, lane to Mabini |
| Higatangan right after another route moved the camera away | Commute | PASS | road to Naval Port, lane to Mabini |
| Camera panned away while the route loads (Agta) | Personal | PASS | drive on the roads (OSRM) |
| Camera panned away while the route loads (Agta) | Commute | PASS | road network, boarding at Talahid Junction 1 |
| Start Navigation to Sambawan (outside the opening view) | Personal | PASS | route drawn, camera shows all of it, card shown |
| Back with a place selected | Personal | PASS | place deselected, route removed, map stays open |
| Close the map and reopen it | Personal | PASS | no errors |

Screenshots from that run (in `docs/panel-compliance/`):

| Destination | Personal | Commute |
|---|---|---|
| Agta Beach Resort (mainland) | `agta-personal.png` | `agta-commute.png` |
| Higatangan Island | `higatangan-personal.png` | `higatangan-commute.png` |
| Sambawan Island | `sambawan-personal.png` | `sambawan-commute.png` |

Note on the screenshots: the destination card shown in them still displays placeholder details (estimated fare
"Free", "3 verified" providers, "Hidden Gem" and other tags). These are not part of the route line; they are
tracked as `AUDIT.md` B-40 (with B-01) and are being corrected in the fare and provider revisions.

## 2. Fares: "localize fare", "Per trip or Per head", "computations for Point A to Point B", "Total fare should be reflected"

Status: done. (a) data model, (b) calculator and API, (c) app screens, (d) admin Fares page with CSV upload and Data health.

In the admin: **Fares** lists every rule (search, filter by town and mode) with add, edit and delete from dropdowns (no typed
place names); a rule that would duplicate another is refused with the existing one to edit instead. **Upload CSV** shows
what each row would do (new, change, same, skipped with the reason) before anything is saved, and a confirmed upload can
be undone. **Data health** lists the rides no rule prices yet, most-used first, each with an **Add fare** button that opens
the form prefilled, plus the rules to verify and any duplicates. Every change is in the audit log.

### What changed

- One source of fares: the `FareRule` collection (from place, to place, mode, per head ₱, per trip ₱, max passengers,
  negotiable, applies in reverse, kind official/estimate, source), managed by the admin through
  `/api/v1/admin/fare-rules` (every change in the audit log). No fare is seeded: the 10 rules come from the fares that
  were already stored on route steps.
- Every ride is priced on each search for the tourist's passengers and basis: the FareRule first (a town counts as
  its main terminal), else an estimate from the road network shown as "≈ ₱x.xx (est.)", else "Fare not yet
  available". Never "Free" or ₱0; walking is "Walk · no fare"; a negotiable ride without a price stays in the total as
  "+ Tricycle (negotiable)". When two rules cover one ride, the one written for that direction wins, then the most
  recently updated.
- Plan a trip, route selection and the map card have passengers (− n +), Per head / Per trip and (Plan a trip, route
  selection) the departure time. The itinerary, route selection's preview and the map card's "See steps" show the
  same step cards: START (the chosen starting point), one card per ride with From, To, depart → arrive, the fare line
  ("₱55.00 × 3 = ₱165.00"), "Wait ~n min" between rides, and ARRIVE with the trip total.

### Evidence (phone, `scripts/run_e2e.ps1 -Target fares`, all 30 checks pass)

| Check | Result |
|---|---|
| Bliss Calumpang → Sambawan, 3 per head, 8:00 AM: START and step 1 = Bliss Calumpang → Bus/Van Terminal | PASS · total ₱780.00 + Tricycle (negotiable) |
| Agta itinerary, 1 per head | PASS · ≈ ₱42.00 |
| Map card, Agta / Higatangan / Sambawan × 1 or 3 people × per head or per trip (12) | PASS · ≈ ₱42.00 / ≈ ₱126.00, ≈ ₱200.00 / ≈ ₱600.00, ₱260.00 / ₱780.00 |
| Route selection, the same 12 | PASS · same totals, no "Free", ₱0 or "null" |
| Admin adds Bus/Van Terminal → Kawayan Terminal · Multicab · ₱75 per head through the API | PASS · map card and route selection show ₱75.00 × 1 = ₱75.00 (total ₱280.00) and ₱75.00 × 3 = ₱225.00 (total ₱840.00) |
| The rule is deleted | PASS · both back to ₱55.00 × 1 = ₱55.00 (the migrated Naval → Kawayan rule), total ₱260.00 |

Screenshots (in `docs/panel-compliance/`): `fares-itinerary-sambawan-1.png`, `fares-itinerary-sambawan-2.png`,
`fares-itinerary-agta-1.png`, `fares-itinerary-agta-2.png`, `fares-map-card-higatangan.png`,
`fares-map-card-sambawan.png`.

## 3. Home: Where to go / Where to eat / Where to stay

Status: done. Home has three tabs. Each shows its own categories (from the data), its own list, "See all", search inside
the tab and a Nearby sort, with an empty message ("No places to eat listed yet") instead of a blank area; a search with no
result in the tab says where else it is found ("Also found in Where to stay (2)"). An Eat or Stay item opens the same
details and "Plan trip" flow, and the trip is for that listing (found by its id, not its name).

One place listed under several tabs (Agta Beach Resort, Coco Grove Beach Resort, Isabelle Island Resort, Mondelo's
Nature Park) keeps separate listings, linked both ways and given one name (admin: "Same place as…"). The app shows them
as one map pin whose card has Go / Eat / Stay chips, and "Also listed under" on the details. The built-in provider list
is no longer shown on any listing (until real providers come in Phase 4).

Phone e2e (`scripts/run_e2e.ps1 -Target home`, 4/4): Eat and Stay tabs list their own places, open one, "Plan trip" gets
that listing; Mondelo's Eat details show Go and Stay; on the map Mondelo's is one pin with Go · Eat · Stay and the Eat chip
switches the card. Screenshots: `home-Eat-list.png`, `home-Stay-list.png`, `home-Eat-details.png`,
`mondelos-details-eat.png`, `mondelos-map-eat.png`.
