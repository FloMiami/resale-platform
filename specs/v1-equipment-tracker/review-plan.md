# Independent review: plan for v1-equipment-tracker

- Plan: `specs/v1-equipment-tracker/plan.md`. Rev reviewed: **977541059768**.
- Spec: `spec.md` @ **ba962671dbdf**. The spec's `Approved:` line (L144) matches this rev.
- Both revs were recomputed with `grep -v '^Approved:' <file> | sha256sum | cut -c1-12` (exit 0) on Wed Dec 9 2026, ~3:45 PM CST. Editing the plan voids this review.
- Reviewer: Grok Bot, using astack-write-plan Review mode with the Tier L rules. I didn't write this plan. Verdicts are JUDGMENT unless marked EXEC. My agreement is not approval.
- No app code exists yet, so I checked the plan against:
  - the local tree: `research/`, `specs/` and `team/` only, not a git repo;
  - the public remote `FloMiami/resale-platform`: GitHub API, `README.md` only (EXEC, HTTP 200);
  - the approved spec;
  - official docs for the tools the plan names.

## 0. Verdict

**Approvable with the listed edits.**

- There are no blockers.
- There are 3 majors. Each is a small edit to the plan, and each exists because a done check wouldn't prove what it claims:
  - M1: the money oracle fails when run as written.
  - M2: the outbox-after-restart case, the core data-loss risk, is tested only against fakes.
  - M3: CI never runs the emulator suites, and the plan names the wrong Java version.
- There are 10 minors. They can be fixed in the same edit or inside the tasks.

The overall approach suits 2 users:
- `BigInt` cents is sane.
- A hand-written service worker is sane.
- Preact plus pure logic modules is a good fit.
- The order puts crypto, sync and rules early as pure logic: T5, then T6, then T7, then T8, before any screens.
- Every AC maps to at least one task.

Counts: **0 blockers, 3 majors, 10 minors.**

## 1. Majors

**M1. The independent money oracle fails when run as written.**
- Where: Verify L115, T2 L70, Risks L57.
- Evidence:
  - From the repo root, `python3 specs/v1-equipment-tracker/rev3-work/check.py` gives **exit 1** (`ModuleNotFoundError: No module named 'golden_check'`). EXEC.
  - It only passes when run from inside `rev3-work/` (exit 0). EXEC.
  - The cause: `check.py` does `sys.path.insert(0,'../review-work')`, which resolves against the working directory, not the file. It then imports `golden_check` from **my review folder**.
  - So it isn't independent of the reviewer's code. It also breaks if `review-work/` isn't part of the G1 push.
  - The plan calls it "the independent oracle" and lists it as a READY gate.
- Fix:
  - Make the oracle a single self-contained file, e.g. `specs/v1-equipment-tracker/oracle/check.py`.
  - Use only `decimal` and no imports from `review-work/`. Resolve paths from `__file__`.
  - Include every AC-2 case plus `be_whole_band`.
  - Update L57, L70 and L115 to point at it.
  - As a second, separate oracle, `review-work/golden_check_rev3.py` is already self-contained (exit 0 from any working directory) and can be kept.

**M2. The core data-loss case is proved only against fakes.**
- Where: T6 L78, T8 L82, T20 L106; spec AC-14.
- Evidence:
  - Spec AC-14 lists `outbox_offline_edit_close_reopen`, `lww_tie_break_deterministic`, `hlc_advances_past_seen`, `future_skew_shows_clock_message` and `version_format` under **"two-client emulator tests"**.
  - The plan puts all five only in T6's pure unit suite (`npm test -- sync/pure`), with a fake storage interface.
  - The failure the spec fixed (rev-3 review M1) is real Firestore SDK behaviour: after a restart, the SDK replays its own persisted queue and rolls back a rejected write with no callback. A fake can't reproduce that.
  - T20 describes "offline add, close, reopen" but names no test.
  - T8's `offline_rejected_write_reconciled` doesn't say the app is restarted.
- Fix:
  - Add `outbox_offline_edit_close_reopen` and a new `outbox_rejected_after_restart` to T8's emulator e2e list.
  - `outbox_rejected_after_restart`: phone A edits offline and closes; phone B writes a newer version; A reopens online; A shows a "replaced edit" and no item is dropped.
  - Use a Playwright persistent context (`launchPersistentContext` with a fixed `userDataDir`, then `context.setOffline`, close, relaunch) so the real IndexedDB, the SDK queue and the outbox survive the restart.
  - Keep the pure tests too.
  - Name the T20 flows as tests, or fold T20 into T8 (see m9).

**M3. CI never runs the rules or e2e suites, and the plan names the wrong Java version.**
- Where: T0 L66, dependency table L34, task rules L64, stop conditions L124.
- Evidence:
  - `ci.yml` in T0 runs typecheck, unit tests, build, gitleaks and audit only. No task adds `test:rules` or `test:e2e` to CI.
  - Yet "CI is green" is part of every task's definition of done. Later PRs could break the rules or sync with CI still green.
  - L34 says the emulator needs "Java 11 or newer". Current Firebase CLI release notes say: "Version 15.0.0 – December 10, 2025 … Breaking change: Removed support for running emulators with Java versions prior to 21" (https://firebase.google.com/support/release-notes/cli).
  - Following the plan's Java 11 guidance, both the CI image and the agent environments would fail the emulator start. Don't rely on the runner's default Java.
- Fix:
  - T7 adds a CI job with `actions/setup-java` (distribution `temurin`, `java-version: 21`), a pinned `firebase-tools` devDependency, and `npm run test:rules`.
  - T8 or T9 adds `npx playwright install --with-deps chromium webkit` and `npm run test:e2e`, both under `firebase emulators:exec`.
  - Change L34 and L124 to "Java 21 or newer".
  - Make the "Java ≥ 21 present" check the first step of every agent task that runs the emulator.

## 2. Minors

| # | Where | Problem | Fix |
|---|---|---|---|
| m1 | T5 L76, L147; runbook step 4 L141 | The plan stores the vault hash as **lowercase** hex. Firestore's `bytes.toHexString()` returns **uppercase** (docs: `b'\x2A'.toHexString() == '2A'`, https://firebase.google.com/docs/reference/rules/rules.Bytes). If the founder pastes the lowercase hash the app shows, every request is denied. The shared vector in T7 should catch it, but only if T7 compares the app's own output with the rules. | Use uppercase hex everywhere: the app's display, `vectors.json`, and the `allowedVaults` constants. Or compare `.toHexString().lower()` in the rules. State which in T5 and T7. |
| m2 | Runbook L138–144 | No step hands the Firebase web config to the build. Without it, step 4 ("open the live app") can't reach the founder's project. Step 1 also leaves out the database location (permanent) and production-mode rules. | Add after step 1: "Send the web config (`apiKey`, `projectId`, `appId`) to the captain. It goes into `src/config/firebase.ts` through a PR and a redeploy (step 3)." In step 1, add "pick a US location (can't be changed) and start in production mode (deny all)". |
| m3 | G1 L132, T0 L66 | G1 says what to leave out but not how. The remote already has a `README.md`, so a fresh `git init` plus push would conflict or overwrite. `team/TEAM.md` L10 states the founder's age and the old 16–28 audience. | In T0, commit `.gitignore` first, with `research/raw/`, `**/__pycache__/`, `node_modules/` and `dist/`. Clone the existing remote; don't run `init`. Before the first push, the captain shows the founder the output of `git ls-files` and `gitleaks detect` on the commit. Remove the age and audience line from TEAM.md in the T0 reword, before G1. Say whether `review-work/` and `rev*-work/` are published. |
| m4 | AC-5; T4 L74, T13 L92 | `link_rel_noopener` and `no_outbound_fetch` aren't assigned to any task. AC-5 maps only to T4, whose pure tests can't check those. | Add both tests to T13's e2e list. |
| m5 | T2 L70 | `calc_props` says "profit never decreases" with no qualifier. The spec limits that to flat, percent and marginal rules; with whole bands profit does drop (EXEC: −$200.00 at $20,000). | Copy the spec's qualifier into the test description. |
| m6 | Order: T17 L100 | The plan's own top risk is that Trusted Types or the CSP break the Firebase SDK, and it's checked only in T17, after all the screens. If the founder declines to weaken the CSP, the backend choice is reopened late. | Add a Chromium run with Trusted Types and the exact CSP to T8's e2e: Firestore read, write and listen on the emulator, with zero violations. T17 keeps the full-app sweep. |
| m7 | T12–T15 deps | The Design screens wait for T8, the biggest backend task. That's poor parallelism for cloud agents. | The screens depend on a `Store` interface with an in-memory fake (part of T6). Switch to the real store when T8 lands. |
| m8 | T19 L104 | "`npx vite preview` serves the app" is a long-running server, not a check that exits 0. | Replace it with a Playwright test against preview at `/resale-platform/`: assets load, the service worker scope is `/resale-platform/`, and the offline shell works. |
| m9 | T8 L82, T20 L106 | T8 is large (store, outbox, locks, schema guard, cap, probe, 12 e2e tests), and T20 mostly repeats T8's flows. | Split T8 into T8a (store, outbox, locks, reconcile) and T8b (schema guard, cap, probe, pending count). Fold T20's named flows into T8a. |
| m10 | Tests and production data | Nothing says the emulator and e2e suites use a `demo-*` project ID, so a misconfigured test could point the SDK at the real project. | Use `projectId: "demo-resale"` for every test run. Select the production config only in the Pages build. |

## 3. Things the plan gets right (checked, no change needed)

- **Dependencies are minimal and justified.** There's no decimal library, no Workbox, no router and no state library.
  - `BigInt` with exact fractions for rates (10.25% = 1025/10000) and half-up rounding on each line is about 60 lines of code and easy to test.
  - A hand-written service worker is reasonable for an app shell of a few files. It must version its cache per build and never cache `googleapis.com`; T11 says the second part already.
  - `jsqr` is old but stable and has no dependencies. It's the right call, because Safari has no `BarcodeDetector`.
- **Order:** money comes first (T1, T2), then crypto (T5), pure version and outbox logic (T6), rules on the emulator (T7) and the sync layer (T8), all before any screen. The shared vectors tie T5 to T7.
- **Matches the spec:**
  - Every spec check name appears in a task, except m4.
  - The rev-3 leftovers (m3–m10) are each assigned to a task.
  - The added items are harmless: restricting the API key to the Firestore API, `docs/BACKEND.md`, and the Ritchie Bros preset shipping as "unverified" (consistent with AC-3).
  - I found no scope beyond the spec.
- **Gates:** new dependencies, credentials and billing are gated (G0–G3). No deploy from CI and no Firebase secret in CI. Agents never push to `main`.
- **Size for 2 users:** 21 tasks with three agent roles is a lot. But most tasks are thin, and the Tier L parts (money, crypto, sync, rules) are where the spec says the risk is. The only trims I'd make are m9 (fold T20 into T8) and keeping the T18 dry run to rotation (b) only.

## 4. EXEC evidence

- Rev recompute: plan `977541059768`, spec `ba962671dbdf`. The approval line matches.
- `python3 specs/v1-equipment-tracker/rev3-work/check.py`:
  - from the repo root: exit 1, `ModuleNotFoundError` (M1);
  - from `rev3-work/`: exit 0.
- `review-work/golden_check_rev3.py`: re-run now, exit 0 from any working directory (11 golden cases, both edges, `be_whole_band` $20,222.22, 6,000-rule sweep with 0 violations).
- A diff of the C-8 and AC-2 lines between rev 85dc8a15e622 and the approved spec shows no change to the money math. Only the AC-20b rotation text and a label changed.
- Remote repo contents (GitHub API): only `README.md` (m3).
- Sources fetched:
  - Firebase CLI release notes (Java 21) for M3.
  - `rules.Bytes` reference (uppercase `toHexString`) for m1.
