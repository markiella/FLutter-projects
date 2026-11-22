# BiliRoute — Full Audit Report

Date of audit: 2026-10-27 · Scope: live system (database, API, app, admin), git repository, test evidence, thesis manuscript
(`BiliRoute_final_with_results.pdf`) and the defense deck (`BiliRoute-Final-Defense-v2.pptx`).

## 1. How this audit was done

Checked by running things, not by reading claims:
- Live MongoDB, read-only (counts, field values, parameters, providers, fares, advisories, guides, contacts).
- Live suggestion service called directly for Higatangan Island, Sambawan Island and Agta Beach Resort from Naval.
- Road-network validator on the live data (`validateNetwork`).
- Full API test run with coverage (336 of 338 pass), app tests (157 pass), `network.test.js` failure details.
- Git: branches, upstreams, commit dates, tracked secrets, ignored files.
- Manuscript read page by page (all 142 pages), compared with the database and the code.

Not verifiable from here: the questionnaires and raw responses, who the evaluators were, the Tourism Office validation
itself, field accuracy of fares and paths, a release build of the app, real-device performance, and a security
penetration test (only a secret-leak scan was done).

## 2. Verdict

| Area | Status | One line |
|---|---|---|
| Core algorithm (Algorithm 1) | Green | Behaves as designed; 12 of 12 scenarios pass; parameters in the database equal Table 4.7. |
| Test evidence | Amber | Real numbers, but "31 tests" understates a 495-test suite with 2 failing, and the scope of coverage is undocumented. |
| Manuscript vs live system | Red | Several facts and counts in Chapter IV no longer match the system. |
| Manuscript completeness | Red | Empty abstract, placeholders, missing appendices, wrong table of contents. |
| Objective 4 (white-box criteria) | Red | Four of eight promised criteria are not measured. |
| Data quality in the app | Amber | Placeholder fares, draft guides, missing emergency numbers, stub legal pages. |
| Deployment and release | Red | Works only on the developer PC over USB (`localhost` via adb reverse); no hosted API, no release build. |
| Repository safety | Red | 10 commits exist only on local branches; main is stale. |
| Defense deck | Green | Complete; depends on the fixes above for its numbers. |

## 3. Critical findings (fix before the defense)

**C1. No record of which build was evaluated, and the system has changed since.**
Nothing was committed between 2026-10-09 and 2026-10-26 23:22, so the build the evaluators used on Oct 25–26 cannot be
identified from git. After the evaluation window the system changed a lot: sea lines removed and redrawn, Phase 4 added,
commute walk-straight rule, pin radius, outside-Biliran Map behavior, Personal map mode, new layout, Port 2 moved to
Ol-og. The manuscript screenshots (Figures 4.1–4.13) show the older build.
Fix: decide and state which version is the "evaluated version" and which is the "final version"; tag the final one
(`git tag v1.0-defense`); re-capture the screenshots you will show, or label them with the date.
Effort: 1 h.

**C2. Chapter IV facts that disagree with the live system.**

| Manuscript says | Live system | Where |
|---|---|---|
| 49 starting points, 3 ports | 61 stored: 50 active, 11 inactive; 4 active ports (Maripipi Port 2 added) | Table 4.1, 4.3 |
| 35 route legs: 19 spur, 4 sea (B01–B04) | 41 legs: 23 spur, 6 sea. B01–B04 do not exist; B05–B10 do, and only count when the Phase 4 switch is on | Tables 4.1, 4.5, H1 |
| 20 junction points | 22 records: 20 junctions, 1 trailhead, 1 boat landing | Table 4.4 |
| 0 verified transport providers | 3 verified; one is a team member entered as "Habal-habal", note "Test" | Table 4.1, UTAUT2 text |
| Self-hosted OSRM built from Philippine OSM data | The API uses the public FOSSGIS servers (`routing.openstreetmap.de`) and the app uses the public OSRM demo (`router.project-osrm.org`) | Table 3.1, Implementation Plan, Fig 3.3 text |
| Figure 3.2 shows "Mapbox refinement" | The system uses OSRM | Fig 3.2 image |
| Higatangan reached "from Naval Port" (B01) | Routes now end at Higatangan Port (Mabini) or (Libertad); the three Higatangan ports are inactive starting points | Table 4.2, 4.5 |
Fix: either update the manuscript tables from the database (a script can export them) or change the data, then say
which. Remove or relabel the test provider. Replace the OSRM claim with what is true or deploy a real OSRM server.
Effort: 3–4 h.

**C3. The system is not deployable as described.**
The app reaches the API at `localhost` through `adb reverse` over USB, because the router blocks phone-to-PC traffic.
There is no Dockerfile, Procfile or hosted API, and no release APK was built. The manuscript says tourists use it over
the internet and that the final version is "prepared for deployment".
Fix: either host the API (for example Railway) with MongoDB Atlas and build a release APK, or write the demo setup
honestly (PC plus USB, or a hotspot) and rehearse it. Effort: 4–6 h to host, 1 h to document the local demo.

**C4. Objective 4 promises eight criteria; four are not measured.**
Objective 4 lists statement, branch, condition, path, loop, data flow, error handling and code quality. Chapter IV
reports statement and branch only. Condition, path and data flow are "not measured"; code quality is blank.
Fix: run ESLint and `dart analyze` and report code quality (about 30 min); then either measure the rest or reword
Objective 4 and the Testing Plan so they match what was done. Effort: 1–2 h.

**C5. Work exists only on this machine.**
`scenario-tests` and `phase4-sea-legs` have no upstream. They hold 10 commits, from the restore point to the test
results. `main` still points at the 2026-10-09 commit. Untracked: `coverage-scenario/`, a lane backup file, the schema
file, the audit report.
Fix: merge into `main`, push all branches, tag, and add `coverage-scenario/` to `.gitignore`. Effort: 15 min.

## 4. High findings

**H1. Manuscript blanks and errors.**
- Abstract (page v) is empty.
- `[year]` and `[date]` in "Data Gathered"; `[number]` three times in Chapter III (evaluators, respondents) while
  Chapter IV gives 5 and 10; Table 4.11 (private vehicle results) is empty; Table 4.12 "Overall code quality" is blank.
- The table of contents lists Appendices A–G (pages 80–93); the PDF contains only Appendix H.
- Table of contents page numbers belong to an earlier draft (Chapter I is listed on page 12, Chapter IV on page 48;
  they are on pages 1 and 81).
- The List of Figures does not match the body (it lists "3.2 System Architecture" and skips numbers; no Figure 4.x are
  listed); the List of Tables calls Table 4.14 "Defects Found and Corrected" while the body says "Defects Found" and
  nothing was corrected.
- Typos: "`Bcompare" (page 1), a duplicated sentence "Figure 4.7 shows the destination browsing screen" (page 105),
  "It's At a Glance", "he Dashboard Page" (Fig 3.22).
- The respondent comments and the improvements made in response (asked for earlier) are not in the manuscript.
Effort: 3 h.

**H2. Test evidence needs context.**
"All 31 automated tests passed" counts 20 backend and 11 app tests. The suites hold 338 backend tests (2 failing) and
157 app tests. Coverage (79.47% / 70.73%) was measured over the whole backend suite. The module boundaries in
Table 4.13 (which lines count as "reachability check", "nearest neighbor search" and so on) are my choice and are not
written down anywhere in the manuscript. Scenario 10 (offline) has no app test (D-03).
Fix: add a short appendix with the commands, the file and line ranges per module, and the test counts; fix or remove
the two stale tests. Effort: 1 h.

**H3. Data quality in the live app.**
- 708 Multicab steps have a fare of ₱0 and are marked negotiable, so tourists see "Fare varies" for a fixed-fare
  mode; 11 more steps show ₱0 as non-negotiable ("Free"). Figure 4.10 shows the "₱0 placeholder" notice.
- All 4 Getting to Biliran guides are published and carry "Draft — check times, fares and terminals with the Tourism
  Office before publishing."
- All 4 boat schedules (`LegSchedule`) are provisional.
- 6 of 7 emergency contacts have no phone number (the app shows "Number not yet provided"). This is the safety feature.
- Privacy and Terms pages are about 190 characters each; the contact page body is empty. The app stores accounts.
- 3 legs are marked "needs review"; 10 destinations are still drafts.
- 17 network warnings: several spurs end 200–290 m short of their destination pin (S03, S08, S09, S13, S17) and some
  spurs lead to names that are not published destinations.
Fix: needs real data from the Tourism Office (fares, numbers, legal text); I can script the clean-up once you have it.

**H4. Phase 4 is undecided.**
The switch is off. Island trips work today (verified: Sambawan and Higatangan return a trip from Naval from stored
routes), but the network graph used by the phone offline and by the Map tab has no active sea legs. The comparison
report lists 80 trips as "slower/dearer", mostly because the stored Port 2 ↔ Maripipi Port habal-habal step says
about 4 minutes for a 7 km road. Lane ends sit 260–320 m from the Kawayan and Naval port pins.
Fix: decide on, then either update the stored step and switch on after reviewing the report, or leave it off and say so
in the manuscript. Effort: 1–2 h plus your decision.

**H5. Two suggestion code paths in the app; the manuscript describes one.**
The server runs Algorithm 1 (T = 800 m, A = 30 m, τ = 8 s). The Plan trip screen also uses `StartingPointResolver`,
which hardcodes a 3 km auto-suggest threshold, k = 5 and no A/τ check, and its comments still mention Mapbox.
Fix: route Plan trip through the server algorithm (with the offline suggester as fallback), or document both.

**H6. Evaluation design will be questioned.**
5 experts (4 of them with 1–2 years' experience) and 10 respondents on convenience sampling; only 5 UTAUT constructs
are used (UTAUT2 adds hedonic motivation, price value and habit); no reliability figure; no questionnaire or raw data in
the manuscript (Appendix G is listed but absent).
Fix: rename to "UTAUT-based" or add the missing constructs; add the questionnaire and the raw scores as appendices;
report Cronbach's alpha if the item scores exist.

## 5. Medium and low findings

| ID | Finding | Fix |
|---|---|---|
| M1 | Two stale tests fail in `network.test.js` (kit import distance 196 vs ≤ 126.08; validator expects 1 unreachable, finds 6) | Update the expectations |
| M2 | D-01 is still open: `removeSeaLines.test.js` deletes `backups/sea-lines-removed.json` on every full run | Point the test at a temporary copy |
| M3 | 5 of 83 published destinations are not reachable by the network logic | List them with the validator, add spurs or sea legs |
| M4 | Tourist profile photo upload is not wired (admin Cloudinary upload works) | Add the endpoint, or remove the button |
| M5 | No menu link to Getting to Biliran (only the banner and Plan trip) | Add a Profile or Home entry |
| M6 | Destination "Estreller Sunset View Spring Pool" does not match spur S21's target name | Align the names |
| M7 | `google_maps_flutter` is a dependency although maps use MapLibre (only the LatLng type is used) | Replace with `latlong2` or the MapLibre type |
| M8 | Time behavior is the lowest ISO rating (3.60) and no performance work or measurement exists | Measure map load and route time; cache; report |
| M9 | Security was only checked for leaked secrets: none tracked, `.env` ignored | Add a short review of roles, rate limits, upload limits |
| L1 | Hidden "[Photo]" text boxes behind photos on deck slide 2 | Delete them |

## 6. What checked out

- Database parameters equal Table 4.7: T 800, W 800, k 5, A 30, τ 8.
- Destination counts equal the manuscript: 23 Go, 43 Eat, 27 Stay.
- All 12 scenario tests pass; coverage numbers reproduce (79.47% statements, 70.73% branches).
- Live suggestions work: Agta Beach (Bus/Van Terminal, walk from junction), Sambawan (multicab, habal-habal, boat, habal-habal, boat), Higatangan (boat).
- No secrets are tracked; `.env` files are ignored. No admin credentials found in tracked files.
- App tests: 157 of 157 pass.
- The deck, schema file and scenario results file exist and agree with the manuscript text.

## 7. Suggested order of work

| Order | Task | Who | Time |
|---|---|---|---|
| 1 | Merge, push, tag (C5) | Me | 15 min |
| 2 | Decide evaluated vs final version; re-capture key screenshots (C1) | You | 1 h |
| 3 | Reconcile counts and facts, remove test provider (C2) | Me, then you review | 3–4 h |
| 4 | Code quality results; align Objective 4 (C4) | Me | 1–2 h |
| 5 | Fill blanks, abstract, TOC, lists, typos (H1) | Document lead | 3 h |
| 6 | Real data from the Tourism Office: fares, numbers, legal pages, guides (H3) | You, then me | external |
| 7 | Deployment or documented demo setup (C3) | Me | 1–6 h |
| 8 | Test appendix, stale tests, D-01 (H2, M1, M2) | Me | 1.5 h |
| 9 | Phase 4 decision (H4) | You, then me | 1–2 h |
| 10 | Unify suggestion paths (H5) | Me | 2 h |
| 11 | Evaluation appendices; rename UTAUT2 (H6) | Document lead | 2 h |

Total: about 12–15 hours of work plus the Tourism Office data and your decisions.
