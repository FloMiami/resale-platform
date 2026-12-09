# Plan: Equipment flip tracker, v1

Spec: specs/v1-equipment-tracker/spec.md @ ba962671dbdf
Tier: L. Needs an independent plan review before approval. The review of rev 977541059768 (`review-plan.md`) is folded in below; see "Review disposition". This rev needs a re-check.
Status: DRAFT, rev 2. Not approved. No app code exists yet; nothing has been pushed. Evidence labels: EXEC (a command's exit code), HUMAN (a person checks), JUDGMENT (opinion).

## Approach
A static PWA built with Vite and TypeScript, written in Preact, deployed to GitHub Pages at `/resale-platform/`. It talks only to Firestore (Spark plan) through the web SDK. All logic that matters is plain TypeScript with no framework or network in it, so it's testable by itself:
- `money/`: exact cents using `BigInt`, with rates as exact fractions. No decimal library.
- `crypto/`: WebCrypto only.
- `sync/`: the pure version, hybrid-clock and merge logic, plus a `Store` interface with an in-memory fake.

The UI is a thin layer on top and builds against the fake store until the real one lands. The Firestore rules and the real sync layer are tested against the Firebase emulator, in CI, under project ID `demo-resale`.

Choices and why:
- **Money math as `BigInt` cents.** Half-up rounding at every computed line is easy to prove, and there's no dependency (spec C-8). Rejected: `decimal.js` (an extra dependency for about 60 lines of code).
- **Hand-written service worker, no Workbox or `vite-plugin-pwa`.** The app shell is a handful of files. A hand-written worker also gives full control over never caching Firestore traffic, versioning its cache per build, and update checks (AC-17). Rejected: Workbox (large, and the app doesn't need its features).
- **Preact, not hand-rolled DOM or React.** About 4 KB. It renders through DOM calls, with no `innerHTML`, so `require-trusted-types-for 'script'` works (spec m7).
- **In-memory screen routing, no URL routing.** The URL fragment holds the secret and GitHub Pages can't serve deep paths on refresh. Screen state lives in memory and in `history.state`, never in the URL, so the address bar stays clean.
- **App-level outbox plus Firestore's own cache.** Spec AC-14 requires it, because the SDK's queue gives no rejection callback after a restart. That case is tested with a real browser restart, not a fake (T8a).
- **`firebase-tools` is used only for the emulator and rules tests.** Rules and hosting are never deployed from CI, because that would need a credential. The founder deploys rules by hand (runbook).
- **Rejected alternatives:** a Cloudflare Worker backend, Supabase, and in-app key rotation. The spec already decided these.

## Dependencies (each one is an approval gate: nothing is installed until the founder approves this plan)
| Package | Kind | Why it's needed | Used by |
|---|---|---|---|
| `firebase` (modular: `app`, `firestore`) | runtime | Firestore is the chosen backend; its offline cache and queue are the sync foundation | T8a |
| `preact` | runtime | UI rendering without `innerHTML`; 4 KB | T11–T16 |
| `qrcode-generator` | runtime | Show-QR; tiny, no dependencies | T16 |
| `jsqr` | runtime | Scan-QR; Safari on iPhone has no `BarcodeDetector` | T16 |
| `typescript`, `vite`, `vitest` | dev | Type checks, bundling, unit tests | T0 |
| `fake-indexeddb` | dev | Test the outbox without a browser | T6 |
| `@playwright/test`, `@axe-core/playwright` | dev | e2e on phone-sized viewports, offline mode, persistent-context restarts, request capture, contrast checks | T8a onward |
| `@firebase/rules-unit-testing`, `firebase-tools` (exact pinned version) | dev | Rules and sync tests on the Firestore emulator. **The emulator needs Java 21 or newer** (Firebase CLI 15.0.0 dropped older Java; release notes via `review-plan.md` M3). CI installs it with `actions/setup-java` (Temurin 21). The founder's box has no Java. | T7, T8a |
| `gitleaks` | CI binary, not npm | Secret scan (AC-12, AC-19) | T0 |
| Python 3 standard library | oracle only | `oracle/money_oracle.py`, an independent money check; not part of the app or its CI | T2, Verify |

Not used: any router, state library, CSS framework, icon font, analytics, Workbox, or decimal library. Any other package needs a one-line reason in the PR and the captain's OK. Lockfile committed; `npm ci` only.

## Files touched (all new; the repo has only `research/`, `specs/` and `team/` locally, and only `README.md` on the remote)
- Repo root: `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `playwright.config.ts`, `firebase.json` (emulator config, project `demo-resale`), `firestore.rules`, `.gitignore`, `.github/workflows/ci.yml`, `.github/workflows/pages.yml`, `.gitleaks.toml` (only if needed).
- `index.html` (CSP meta tag first in `<head>`), `public/`: `manifest.webmanifest`, `sw.js`, `frame-guard.css`, icons.
- `src/boot/`: `first.ts` (fragment capture and strip, frame-guard reveal; runs before anything else).
- `src/money/`: `cents.ts`, `feeRule.ts`, `calc.ts`, `breakeven.ts`, `validate.ts`.
- `src/config/`: `firebase.ts` (the founder's public web config, production build only; tests always use `demo-resale`), `prefills.ts`, `presets.ts`, `checklists.ts`, `emissions.ts`, `limits.ts`.
- `src/domain/`: `deal.ts`, `comp.ts`, `url.ts`, `estimate.ts`, `status.ts`, `pnl.ts`, `schema.ts`.
- `src/crypto/`: `hkdf.ts`, `aead.ts`, `aad.ts`, `link.ts`, `vectors.json` (shared with the rules tests).
- `src/sync/`: `store.ts` (interface), `fakeStore.ts`, `firestoreStore.ts`, `version.ts`, `hlc.ts`, `merge.ts`, `outbox.ts`, `vault.ts`, `probe.ts`, `backup.ts`.
- `src/ui/`: tokens, components and one file per screen.
- `tests/`: `unit/`, `rules/`, `e2e/`, `fixtures/golden.json`, `fixtures/research.json`.
- `docs/`: `runbooks.md`, `SECURITY.md`, `DESIGN.md`, `BACKEND.md`.
- `team/TEAM.md` (reworded for this product, with no personal details).
- Already present: `specs/v1-equipment-tracker/oracle/money_oracle.py` and its `.out`.

## Risks and rollback
- **Nothing is live until the founder deploys.** Every task lands as a PR on its own branch into `main`. Rollback is `git revert` of the PR.
- **Pages:** turn Pages off in repo settings to take the site down.
- **Firestore:** remove the vault hash from `allowedVaults` and redeploy the rules to cut off all access. The data stays, encrypted, until the founder deletes the vault in the console.
- **Math bug:** it reaches money decisions. Controls: golden tests (T2); the independent oracle `specs/v1-equipment-tracker/oracle/money_oracle.py` (Python `decimal` only, self-contained, paths from `__file__`; EXEC exit 0 from the repo root, 54/54 checks); and a human check of one real deal against the auction's own numbers (T2).
- **Crypto or rules bug:** could lose data or expose it. The Security agent reviews T5, T7 and T8a; the rules and crypto share a test vector (T5, T7).
- **Trusted Types or CSP breaks the Firebase SDK in Chromium.** This is checked early, in T8a, on the emulator before any screen is built. If it breaks, see the stop conditions: weakening the CSP needs the founder's OK.
- **A test reaches the real project.** All emulator and e2e runs use `projectId: "demo-resale"`. The production config is selected only in the Pages build, and a unit test asserts that test builds never contain it.
- **Shared origin** (spec R-2) is accepted by the founder. Nothing in this plan changes it.
- **The first push publishes things** (gate G1).

## Tasks
Roles: B = Backend agent, D = Design agent, S = Security agent. Each task is one branch (`t<N>-<slug>`) and one PR with the done check's output pasted in. Agents never push to `main`. A task is done only when its done check exits 0 (or its human check is signed), CI is green including the emulator jobs once they exist, and the captain has reviewed it. Any task that runs the emulator first runs `java -version` and stops if it's below 21.

**T0 (B) Scaffold, tooling, first-push hygiene.** ACs: none directly; it wires the AC-12 and AC-19 secret and audit commands. Deps: none.
- Work in a clone of the existing remote (`FloMiami/resale-platform`, which has a `README.md`). Never `git init` and force-push.
- First commit: a `.gitignore` covering `research/raw/`, `**/__pycache__/`, `node_modules/`, `dist/`.
- Repo skeleton and npm scripts; `ci.yml` job `unit`: typecheck, unit tests, build, `gitleaks detect`, `npm audit --audit-level=critical`.
- The captain rewords `team/TEAM.md` for this product and removes the founder's age, the old 16–28 audience line, and any other personal details.
- Done: `npm ci && npm run typecheck && npm test && npm run build && npm run secrets && npm run audit` exits 0; `git ls-files | rg '^research/raw/'` exits 1.

**T1 (B) Exact money core and fee rules.** ACs: AC-1, AC-3. Deps: T0.
- `cents.ts` and `feeRule.ts`: flat; percent with min and cap; bands where each band is a rate or a flat amount, in `whole` or `marginal` mode.
- Half-up rounding at each computed line. Rates of 100% or more are rejected (m8).
- Done: `npm test -- money/feeRule` exits 0 (`fee_rule_eval`: flat, min, cap, whole and marginal bands, flat top band).

**T2 (B) Calculator, break-even, golden tests.** ACs: AC-1, AC-2. Deps: T1.
- `calc.ts`, `breakeven.ts`, `validate.ts` and the prefill config.
- Break-even is computed band by band: profit never decreases within a band, so solve within each band and check the higher band edges (m10). It returns "n/a" when profit never stays >= 0 (m8).
- Fixtures: `golden.json` (the spec's figures); `research.json` (the research script's outputs, generated once by hand and frozen; CI never runs Python).
- Done: `npm test -- money` exits 0. It includes:
  - `calc_table` (>= 40 cases);
  - `calc_props`: with flat, percent or marginal rules, profit never decreases as sale price rises (with whole-price bands it can drop at a band edge, as in `be_whole_band`); ROI sign = profit sign; profit at break-even >= 0.00 and at break-even - $0.01 < 0.00; profit >= 0 at every sampled price above break-even for every rule type; tax counted once;
  - `golden_vermeer` (8), `golden_friend` (3), `be_low_edge`, `be_high_edge`, `be_whole_band`, `prefill_labeled`, `disclaimer_present`, `calc_offline`.
- Also: `python3 specs/v1-equipment-tracker/oracle/money_oracle.py` exits 0 from the repo root (EXEC, run by the captain); its figures must equal `golden.json`.
- HUMAN: the founder checks one real past or live deal against an auction's own fee page.

**T3 (B) Config content: presets, checklists, emissions notices.** ACs: AC-3, AC-9, AC-10. Deps: T0.
- Presets for Purple Wave (flat 10%), BigIron (10%, per-lot cap) and Ritchie Bros (bands, `whole`), each with a source URL, reviewed date and band mode.
- The Ritchie Bros band edges come from a search snippet only, so that preset ships as "unverified" until the founder confirms it against the source page.
- Hosts with per-seller fees get the "fees vary by seller" text, with no preset.
- The generic checklist, the 3 type lists, and one hedged emissions notice per machine class, each with a source and date. Preset suggestion by host is a string match only.
- Done: `npm test -- config` exits 0 (`preset_declares_band_mode`, `preset_stale_warns`, `preset_suggest_by_host`, `checklist_generic_present`, `checklist_by_type`, `checklist_content_has_source`, `emissions_notice_per_class`, `tamper_notice`).
- HUMAN: the founder reads the checklists and presets; a qualified person reviews the emissions wording before he relies on it for California.

**T4 (B) Domain logic.** ACs: AC-4 (validation and model), AC-5 (validation), AC-6, AC-7, AC-8. Deps: T1, T3.
- `url.ts` (validation, punycode warning), `comp.ts`, `estimate.ts`, `status.ts`, `pnl.ts`, `schema.ts`.
- Done: `npm test -- domain` exits 0 (`url_validate`, `comp_validation`, `no_asking_as_sold`, `estimate_from_sold`, `estimate_asking_labeled`, `estimate_never_silent`, `estimate_basis_label`, `comp_mismatch_warning`, `status_transitions`, `sold_requires_actuals`, `pnl_totals`, `variance_calc`, golden Vermeer LOW as actuals); `rg -n "puppeteer|playwright|selenium|cheerio|jsdom" src` exits 1.

**T5 (B) Crypto.** ACs: AC-12. Deps: T0.
- HKDF-SHA256 with labels `enc-v1` and `vault-id-v1`. AES-256-GCM with a random 96-bit IV stored as `iv || ciphertext`.
- AAD is a length-prefixed encoding of `vaultId, recordId, kind, schemaVersion, version, deleted` (m5). Link parse and build.
- Vault hash = SHA-256 over the UTF-8 vault-ID string, as **uppercase** hex, which is what the rules' `bytes.toHexString()` returns. The app displays it in uppercase (m3; plan review m1).
- `vectors.json` has fixed vectors for HKDF, the AAD encoding, an encrypted record and the vault hash, shared with T7.
- Done: `npm test -- crypto` exits 0 (`hkdf_labels`, `aad_vector`, `vault_hash_vector_uppercase`, `decrypt_wrong_key_fails`, `metadata_tamper_detected` with each AAD field flipped and a forged tombstone, `iv_from_csprng` with no repeat in 1,000 writes, `cryptokey_not_extractable`). The Security agent reviews.

**T6 (B) Version, clock, merge, outbox core and the Store interface (pure).** ACs: AC-14. Deps: T0, T5.
- `version.ts`: 15-digit time, `-`, 22-char device ID; the exact regex; string compare.
- `hlc.ts`: persisted high-water mark. `merge.ts`.
- The outbox state machine: remove only on a server-confirmed equal version; a higher, different version makes a "replaced edit"; a future-skew rejection shows "check this phone's date and time" with no retry.
- `store.ts`: the `Store` interface (records, pending count, replaced edits, vault state). `fakeStore.ts`: an in-memory fake the screens build against.
- Done: `npm test -- sync/pure` exits 0 (`version_format`, `lww_newer_wins`, `lww_tie_break_deterministic`, `hlc_advances_past_seen`, `outbox_equal_version_is_success`, `future_skew_shows_clock_message`, `fake_store_contract`). These pure tests stay alongside the emulator versions in T8a.

**T7 (B) Firestore rules, emulator tests, CI rules job.** ACs: AC-13. Deps: T5, T6.
- `firestore.rules`:
  - only the path `/v/{vaultId}/r/{recordId}`;
  - `allowedVaults` holds uppercase hex hashes, compared with `hashing.sha256(vaultId).toHexString()` (m3);
  - get and list allowed in an allowed vault;
  - create and update need the exact field set and types, a `ct` size cap, the version regex, `updatedAt` equal to the time part of `version` and at most `request.time` + 5 min, and a strictly greater version on update;
  - delete always denied.
- `ci.yml` job `rules`: `actions/setup-java` (Temurin, `java-version: 21`), the pinned `firebase-tools` from the lockfile, `npm run test:rules` under `firebase emulators:exec --only firestore --project demo-resale`.
- Done: `npm run test:rules` exits 0 locally and in the CI `rules` job (`rules_list_own_vault_ok`, `rules_unlisted_vault_denied`, `rules_no_root_list`, `rules_no_collection_group`, `rules_field_allowlist`, `rules_ct_size_cap`, `rules_future_skew_rejected`, `rules_older_or_equal_version_rejected`, `rules_tie_by_device`, `rules_delete_denied`, `rules_accept_app_vault_hash`: the app's own hash output from `vectors.json` is accepted by the rules). The Security agent reviews.

**T8a (B) Real store, outbox, locks, reconcile; CSP and Trusted Types gate; CI e2e job.** ACs: AC-14, AC-15, AC-19 (early CSP check). Deps: T6, T7. (Absorbs the old T20.)
- `firestoreStore.ts`: Firestore with `persistentLocalCache` and `persistentMultipleTabManager`, project `demo-resale` in tests.
- IndexedDB outbox. A Web Lock so one tab flushes.
- An item counts as confirmed only from a server snapshot (`fromCache == false`, no pending writes). The outbox is re-checked on launch and on reconnect.
- `ci.yml` job `e2e`: Java 21, `npx playwright install --with-deps chromium webkit`, `npm run test:e2e` under `firebase emulators:exec --project demo-resale`.
- Restart tests use a Playwright persistent context (`launchPersistentContext` with a fixed `userDataDir`, then `context.setOffline`, close, relaunch), so the real IndexedDB, SDK queue and outbox survive the restart.
- Done: `npm run test:e2e -- sync` exits 0 locally and in the CI `e2e` job. Tests:
  - `sync_propagates`, `lww_newer_wins`, `lww_tie_break_deterministic`, `hlc_advances_past_seen`, `version_format`, `delete_tombstone_wins_if_newer`;
  - `offline_rejected_write_reconciled`;
  - `outbox_offline_edit_close_reopen`: phone A edits offline, closes, reopens online; the edit reaches the server and leaves the outbox;
  - `outbox_rejected_after_restart`: A edits offline and closes; B writes a newer version; A reopens online; A shows a "replaced edit" and drops nothing;
  - `outbox_equal_version_is_success`, `outbox_single_tab_flush`, `two_tabs_offline_queue`, `offline_crud_then_sync`;
  - `future_skew_shows_clock_message` (one context's clock 10 minutes fast, no retry loop);
  - `csp_trusted_types_firestore`: Chromium with the exact AC-19 CSP and Trusted Types enforced does a Firestore read, write and listen on the emulator with zero violations.
- The Security agent reviews.

**T8b (B) Schema guard, record cap, vault probe, pending count.** ACs: AC-15, AC-17. Deps: T8a.
- Never write over a newer `schemaVersion`: show "Update the app" and keep the item.
- 2,000-record cap. Persistent-storage request. "N changes waiting" from the outbox plus `hasPendingWrites`.
- Probe (m4): after a new vault is made, one `get`. If it's denied, show "Waiting for the vault to be enabled" and keep the outbox.
- Done: `npm run test:e2e -- sync-guards` exits 0 (`old_client_wont_downgrade`, `outbox_kept_until_update`, `record_cap`, `pending_indicator`, `vault_not_enabled_waits`).

**T9 (B) Boot, key capture and CSP.** ACs: AC-11, AC-19. Deps: T5.
- `boot/first.ts` is the first module. It reads and stores the secret, derives the non-extractable key and the vault ID, and strips the fragment with `replaceState` before the Firebase SDK loads (spec C-6).
- `index.html` carries the exact CSP meta tag as the first element in `<head>`. No `no-referrer` policy, because the API key's referrer restriction needs the default.
- `frame-guard.css` hides `html`, and the bundled script shows it only when `top === self`.
- With no key: "Paste your link", "Scan QR", "Start a new vault", and no Firestore contact.
- Done: `npm run test:e2e -- boot` exits 0 (`open_with_key`, `fragment_stripped_before_firebase`, `no_key_no_network`, `bad_key_rejected`, `paste_link_flow`, `csp_meta_first_and_exact`, `frame_buster`).

**T10 (B) Backup, restore and vault lifecycle.** ACs: AC-16, AC-20. Deps: T8b, T9.
- `backup.ts`: export JSON; import "merge" and "restore: overwrite". Restore first re-reads the vault so the clock passes any newer versions, then writes, and offers "tombstone records not in this file" (m6).
- `vault.ts`: "Copy my link" with the confirm-by-pasting step. "Start a new vault" shows the link and the uppercase hex vault hash and writes nothing.
- "Retire this vault" writes an authenticated `retired` record. Once a phone has seen `retired`, it stays retired on that phone (m9). Unsynced items are shown for re-applying.
- Done: `npm test -- backup` and `npm run test:e2e -- vault` exit 0 (`export_roundtrip`, `import_merge_lww`, `restore_overrides_vandal`, `first_run_forces_copy_confirm`, `export_no_network`, `retired_record_stops_writes`, `retired_shows_unsynced_edits`, `retired_is_sticky`).

**T11 (D) Design system, app shell and PWA.** ACs: AC-18. Deps: T0.
- Tokens, base components, mobile-first (360 px) layout, `manifest.webmanifest`.
- Hand-written `sw.js`: app-shell cache versioned per build; never caches `googleapis.com`; checks for an update on every launch and offers a reload.
- Installs on Android and the iPhone Home Screen. `docs/DESIGN.md`; screenshots in the PR.
- Done: `npm run test:e2e -- pwa` exits 0 (`pwa_manifest_valid`, `sw_offline_shell`, `a11y_contrast`, `tap_target_size`, `update_prompt_shown`).
- HUMAN: the founder installs it on one iPhone and one Android phone; Design confirms no StockX marks, wordmark, signature green or layout grid.

Screen tasks T12–T16 build and test against `fakeStore` (T6), so they can run in parallel with T7–T8b. Each switches to the real store once T8a lands, before merge.

**T12 (D) Quick-add and calculator screens.** ACs: AC-1, AC-4. Deps: T2, T4, T6, T11. Done: `npm run test:e2e -- deal` exits 0 (`quick_add_flow` at 360 px and iPhone size, counting taps outside the keyboard; `calc_offline` in the UI; `disclaimer_present` on every profit figure; `prefill_labeled`).

**T13 (D) Comps, estimates and links screens.** ACs: AC-5, AC-6, AC-7. Deps: T4, T6, T11. Done: `npm run test:e2e -- comps` exits 0 (`comp_label_distinct`, `comp_tos_line_present`, `estimate_never_silent`, `comp_mismatch_warning`, `link_rel_noopener`, `no_outbound_fetch` (saving a deal or comp with a URL contacts only the app origin and the Firestore emulator)).

**T14 (D) Checklist and emissions screens.** ACs: AC-9, AC-10. Deps: T3, T6, T11. Done: `npm run test:e2e -- checklist` exits 0 (`checklist_state_persist`, `emissions_notice_shown_per_class`, `tamper_notice`).

**T15 (D) Statuses and P&L screens.** ACs: AC-8. Deps: T4, T6, T11. Done: `npm run test:e2e -- pnl` exits 0 (`status_transitions` in the UI, `sold_requires_actuals`, `pnl_totals` range filter).

**T16 (D) Settings screen: link, QR, export, import, retire, updates.** ACs: AC-11, AC-16, AC-17. Deps: T10, T11.
- Show-QR and Scan-QR (decoded on the device).
- The notes: "Removing the Home Screen icon removes this phone's copy", the clipboard reminder, and the Safari storage-eviction note, shown once.
- Done: `npm run test:e2e -- settings` exits 0 (`qr_roundtrip`, `first_run_forces_copy_confirm`, `update_prompt_shown`).
- HUMAN: move the link between an iPhone and an Android phone by QR and see the same data.

**T17 (S) Security review and full-app sweep.** ACs: AC-12, AC-19. Deps: T9, T10, T12–T16.
- The whole app in Chromium with Trusted Types enforced (T8a already proved the Firestore SDK): zero CSP or Trusted Types violations on every screen, including the QR libraries.
- Adds `key_never_on_wire`: every request URL, header, body and `Referer`, plus service-worker cache keys, through a session that starts by opening `#k=`; zero hits for the secret in any encoding.
- Also adds `no_console_key`, `no_third_party_origins`, `xss_escape_matrix`, `firestore_payload_shape`, `test_builds_use_demo_project`.
- Writes `docs/SECURITY.md`: threat model, accepted risks R-1 and R-2 in plain words, findings, open items.
- Done: `npm run test:e2e -- security`, `npm run secrets` and `npm run audit` exit 0, and `SECURITY.md` is in the PR.

**T18 (B) Runbooks, with a dry run.** ACs: AC-20. Deps: T10.
- `docs/runbooks.md`: (a) create the vault; (b) manual rotation in the spec's order; and the deploy runbook below, in full.
- Done: HUMAN: the founder dry-runs (a) and (b) against the emulator and signs off (spec AC-20); `npm run test:e2e -- vault` exits 0.

**T19 (B) Pages workflow and post-deploy smoke check.** ACs: AC-19. Deps: T0, T9, T11.
- `pages.yml` builds with `--base=/resale-platform/` and the production `src/config/firebase.ts`, then deploys with GitHub's own Pages actions. No secrets; it never touches Firebase.
- Adds the `deployed_sync_smoke` script and instructions.
- Done: `npm run test:e2e -- preview` exits 0. It's a Playwright test against `vite preview` at `/resale-platform/`: assets load, the service worker scope is `/resale-platform/`, and the offline shell works. The test starts and stops the server itself.
- HUMAN: `deployed_sync_smoke` passes on the live site after the founder-only deploy steps.

## Verify (the whole plan)
All must exit 0 on the final `main`, and the captain runs them himself before saying READY:
- `npm ci && npm run typecheck && npm test && npm run build`
- `npm run test:rules` (emulator; Java 21 or newer)
- `npm run test:e2e` (Playwright under `firebase emulators:exec --project demo-resale`)
- `npm run secrets` (gitleaks detect) and `npm run audit` (`npm audit --audit-level=critical`)
- CI jobs `unit`, `rules` and `e2e` green on the final commit
- `rg -n "puppeteer|playwright|selenium|cheerio|jsdom" src` exits 1
- From the repo root, `python3 specs/v1-equipment-tracker/oracle/money_oracle.py` exits 0. It's the independent money oracle: self-contained, `decimal` only, 54 checks. EXEC on 2026-12-09 from `/workspace/resale-platform`: exit 0, 54/54. A second, separate oracle is the reviewer's `review-work/golden_check_rev3.py`.
- HUMAN:
  - the AC-2 real-deal check;
  - presets and checklists read by the founder;
  - emissions wording reviewed;
  - install on iPhone and Android, and move the link by QR;
  - runbook dry run;
  - `deployed_sync_smoke` on the live site.

## Stop conditions
Stop and report to the captain instead of improvising when:
- an AC can't be met without a new dependency, a paid service, a credential, or a billing account
- the spec is wrong or missing something, or the spec's rev stops matching `ba962671dbdf` (an edit voids the approval)
- Trusted Types or the CSP would need weakening to make the Firebase SDK or a library work
- Firestore rules can't express a required check
- Java 21 or newer, or the emulator, isn't available in the agent's environment
- any test would point at a project ID other than `demo-resale`
- a task would need to fetch an auction site or copy its content
- a golden test or the oracle disagrees with the spec's numbers (never edit expected values to match the code)
- any step would push to `main`, deploy, or publish without the founder's go-ahead
- a secret, API key, vault secret or link would be written anywhere other than the user's browser storage

## Approval gates (the founder decides before they happen)
- **G0:** approval of this plan, including the dependency table.
- **G1:** the first push to the public repo `FloMiami/resale-platform`. How:
  1. Clone the existing remote (it has a `README.md`); don't `git init` or force-push.
  2. Commit `.gitignore` first.
  3. Leave out `research/raw/` (saved copies of auction pages).
  4. Before pushing, finish the TEAM.md reword with the age and personal details removed.
  5. The captain shows the founder `git ls-files` and a clean `gitleaks detect` on that commit.
  Published: `specs/` (spec, plan, reviews, `oracle/`, `review-work/`, `rev*-work/`), `research/heavy-equipment.md` and `research/flip_calc.py`, and `team/`. The founder can strike anything from that list. Everything pushed is public.
- **G2:** launching the cloud agents on the repo.
- **G3:** anything that would attach a billing account to Firebase.

## Founder-only deploy runbook (HUMAN; full steps go in `docs/runbooks.md`, T18)
Only the founder can do these. The captain and the agents can't.
1. **Create a Firebase project** on the free Spark plan in his Google account. Don't add a billing account. Create the Firestore database in Standard edition, pick a US location (it can't be changed later), and start in **production mode** (deny all) until step 5.
2. **Send the captain the web-app config** (`apiKey`, `authDomain`, `projectId`, `appId`). These values are public by design. They go into `src/config/firebase.ts` in a PR, and the site is redeployed (step 4).
3. **Restrict the browser API key** in the Google Cloud console to HTTP referrer `https://flomiami.github.io/*` (the whole origin, not a path; keep the default referrer policy) and to the Cloud Firestore API.
4. **Enable GitHub Pages** for the repo, source "GitHub Actions", and tick "Enforce HTTPS". Confirm there's no `FloMiami/FloMiami.github.io` repo.
5. **Make the vault.** Open the live app, tap "Start a new vault", copy and confirm the link, and read the **uppercase** hex vault hash it shows. Paste it exactly into `allowedVaults` in `firestore.rules` and deploy the rules from the Firebase console or CLI. This is the only way a vault becomes usable.
6. **Give his friend the link by QR code**, not in a text. Both phones open it.
7. **Run `deployed_sync_smoke`**: one phone adds a test record and the other sees it. Do it again after any API-key change.
8. **To rotate the link later,** follow runbook (b). Never delete the old vault until both phones show 0 waiting changes.

## Plan-level minors from the spec's review disposition
- **m3:** the vault hash is SHA-256 of the UTF-8 vault-ID string, as uppercase hex, compared in the rules with `hashing.sha256(vaultId).toHexString()`; one shared vector. T5, T7, T10.
- **m4:** probe with one `get`; if it's denied, show "Waiting for the vault to be enabled" and keep the outbox. T8b.
- **m5:** length-prefixed AAD with a test vector. T5.
- **m6:** restore re-reads the vault first, then writes; offers "tombstone records not in this file". T10.
- **m7, Trusted Types half:** checked early on Firestore (T8a) and across the whole app (T17). A default policy only with the founder's OK.
- **m8:** a band can be a rate or a flat amount; rates of 100% or more are rejected; break-even shows "n/a" when none exists. T1, T2.
- **m9:** `retired` stays sticky on each phone. T10.
- **m10:** break-even is computed band by band. T2.

## Review disposition (`review-plan.md`, rev 977541059768)
- **M1:** fixed. New self-contained oracle `oracle/money_oracle.py`. It passes from the repo root (EXEC, exit 0, 54/54). Risks, T2 and Verify now point at it.
- **M2:** fixed. T8a has `outbox_offline_edit_close_reopen` and `outbox_rejected_after_restart`, using a Playwright persistent context with a real offline, close and relaunch. The old T20 is folded into T8a, and its flows are named tests.
- **M3:** fixed. CI jobs `rules` (T7) and `e2e` (T8a) use Java 21 via `actions/setup-java`, a pinned `firebase-tools`, and `firebase emulators:exec`. Every Java reference now says 21.
- **m1:** uppercase hex everywhere (T5, T7, T10, runbook step 5), plus the test `rules_accept_app_vault_hash`.
- **m2:** runbook steps 1 and 2 (location, production mode, web config).
- **m3:** G1 and T0 (clone, `.gitignore` first, no `research/raw/`, TEAM.md personal details removed, `git ls-files` and gitleaks shown, the published list stated).
- **m4:** `link_rel_noopener` and `no_outbound_fetch` are in T13.
- **m5:** the qualifier is copied into T2.
- **m6:** the Trusted Types check moves into T8a.
- **m7:** screens build against `fakeStore`.
- **m8:** the T19 done check is an exiting Playwright test.
- **m9:** T8 is split into T8a and T8b, and T20 is folded in.
- **m10:** `demo-resale` is used everywhere in tests, with the test `test_builds_use_demo_project`.
- **Not applied:** trimming the T18 dry run to rotation (b) only. Spec AC-20 requires both (a) and (b).

## AC-to-task map
AC-1: T1, T2, T12 · AC-2: T2 · AC-3: T1, T3 · AC-4: T4, T12 · AC-5: T4, T13 · AC-6: T4, T13 · AC-7: T4, T13 · AC-8: T4, T15 · AC-9: T3, T14 · AC-10: T3, T14 · AC-11: T9, T16 · AC-12: T5, T17 · AC-13: T7 · AC-14: T6, T8a · AC-15: T8a, T8b · AC-16: T10, T16 · AC-17: T8b, T16 · AC-18: T11 · AC-19: T0, T8a, T9, T17, T19 · AC-20: T10, T18
Approved: 8e12fb9e3c33 by Alexandro Soto 2026-12-09 16:57 CST (approved in chat: "Plan approved")
