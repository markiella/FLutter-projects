# BiliRoute scenario test results

Automated scenario tests of the starting-point suggestion algorithm (Algorithm 1), run on controlled test data in an
isolated in-memory database, with the routing servers (OSRM) simulated. Run date: 2026-10-27, branch `scenario-tests`.

## Table 4.10 — Starting-point suggestion test scenarios

| No. | Scenario | Expected Result | Actual Result | Suggested Starting Point | Result |
|---|---|---|---|---|---|
| 1 | Mainland destination with a direct route from a nearby starting point | Nearest reachable starting point suggested with alternatives | Nearest point suggested with 4 alternatives; walking, sikad-sikad and motorcycle options shown; no warning | P1 (alternatives P2–P5) | Passed |
| 2 | Island destination; tourist on the mainland | Starting point with a land route to the port suggested; trip shown as land and sea legs | Trip returned as Multicab (land) then Boat (sea) | Jetty Shed | Passed |
| 3 | Nearest starting points have no route to the destination | Farther reachable starting point suggested | Nearest point skipped; farther point with a route suggested | Far With Route | Passed |
| 4 | Nearest reachable starting point is farther than T | Starting point suggested with a "far" warning and a note on waiting along the main road | FAR and ROADSIDE_WAITING flags; "2.x km away; motorized access is advised"; main-road waiting note and 3 safety tips | Distant Terminal (about 2.2 km) | Passed |
| 5 | Sea route from one port closed by an advisory; another port available | Closed route and reason shown; next available starting point suggested | Closed port listed with "Advisory: Typhoon signal #2"; shorter-route-closed message; open port suggested | Open Port | Passed |
| 6 | All routes to the destination closed by an advisory | Advisory reason shown; route blocked | Status ROUTE_BLOCKED; "All routes … are currently unavailable"; reason "Advisory: Landslide" | None | Passed |
| 7 | Destination has no route records | Notice that the destination has no supported route | Status NO_SUPPORTED_ROUTE; "has no supported public transport route yet" | None | Passed |
| 8 | GPS position unavailable or permission denied | Available starting points listed by name and municipality | Status NO_POSITION; "Location unavailable…"; points without a route left out; the rest listed alphabetically | None (Alpha, Zeta listed) | Passed |
| 9 | GPS accuracy worse than A or fix older than τ | Tourist asked to refresh or set the location | 55 m accuracy and a 20 s old fix each gave REFRESH_LOCATION; a manually set location skipped the check and returned OK | None | Passed |
| 10 | Device offline | Candidates ordered by Haversine distance; straight-line distance indicated | Candidates in straight-line order, every distance marked straight-line (backend test) | A (alternatives B, C) | Passed |
| 11 | Off-road destination farther than W from its junction | Route shown through the junction, with a tricycle or habal-habal (pakyaw) last leg | Multicab to the junction, then Habal-habal with a negotiable fare | Junction Shed | Passed |
| 12 | Island destination outside the boat schedule | Sea leg treated as closed; schedule reason shown; next point suggested or route blocked | At 2 PM: ROUTE_BLOCKED, "the last trip leaves at 12:00". At 10 AM: OK | Naval Port (blocked at 2 PM, available at 10 AM) | Passed |

Result: 12 of 12 scenarios passed (backend: 20 of 20 tests in `startingPointSuggestion.test.js`; app: 11 of 11 tests in
`offline_starting_point_suggester_test.dart` and `starting_point_suggestion_test.dart`).

## Table 4.13 — Code coverage (backend, Jest)

| Module | Statements | Statement Coverage (%) | Branches | Branch Coverage (%) |
|---|---|---|---|---|
| Reachability check | 88 | 84.1 | 52 | 63.5 |
| Haversine distance function | 6 | 100.0 | 0 | n/a (no branches) |
| Nearest neighbor search and ranking | 18 | 100.0 | 30 | 60.0 |
| Threshold and warning logic | 13 | 100.0 | 6 | 100.0 |
| Route feasibility validation | 38 | 86.8 | 45 | 68.9 |
| Authentication API | 187 | 65.8 | 68 | 52.9 |
| Record management API | 473 | 66.2 | 258 | 65.1 |

All backend source: 4,147 statements (79.47%), 2,173 branches (70.73%), 562 functions (85.23%).
App (Flutter, line coverage): `offline_starting_point_suggester.dart` 91.1%, `offline_network.dart` 91.3%.

## Table 4.14 — Defects found

| Defect ID | Module | Description | Suggested correction |
|---|---|---|---|
| D-01 | Test suite | `removeSeaLines.test.js` deletes the tracked backup file `backups/sea-lines-removed.json` on every full run | Point the test at a temporary copy |
| D-02 | Record management API | `advisory.controller.js` is not loaded by any test (0% coverage) | Add tests for advisory create, update and delete |
| D-03 | Offline mode (app) | The offline suggester measures distance along the saved road map and never marks it as straight-line, so scenario 10 has no app-side test | Add an app test for the straight-line fallback in `StartingPointResolver` |

## Notes

- Mismatch with the thesis: the code sets no limit on transfers for island destinations. The transfer count is only a tie-breaker between candidates.
- Mismatch with the thesis: `StartingPointResolver` in the app auto-suggests within a fixed 3 km, not T = 800 m.
- GPS accuracy A and fix age τ are checked in the backend and in the app's offline suggester.
- Tools: Node 22.20.0, Jest 30.5.2, supertest 7.2.2, mongodb-memory-server 11.2.0, mongoose 8.24.4, Flutter 3.38.9.
- Run date: 2026-10-27.
