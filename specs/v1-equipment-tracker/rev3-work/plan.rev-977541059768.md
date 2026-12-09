# Plan: Equipment flip tracker, v1

Spec: specs/v1-equipment-tracker/spec.md @ ba962671dbdf
Tier: L. Needs an independent plan review (`review-plan.md`) before the plan is approved.
Status: DRAFT. Not approved. No code exists yet and nothing has been pushed. Evidence labels: EXEC (a command's exit code), HUMAN (a person checks), JUDGMENT (opinion).

## Approach
A static PWA built with Vite and TypeScript, written in Preact, deployed to GitHub Pages at `/resale-platform/`. It talks only to Firestore (Spark plan) through the web SDK. All logic that matters is plain TypeScript with no framework or network in it, so it's testable by itself:
- `money/`: exact cents using `BigInt`, with rates as exact fractions. No decimal library.
- `crypto/`: WebCrypto only.
- `sync/version.ts`: the pure version, hybrid-clock and merge logic. Firestore and IndexedDB are wrapped behind small interfaces so unit tests run without them.

The UI is a thin layer on top. The Firestore rules and the sync layer are tested against the Firebase emulator.

Choices and why:
- **Money math as `BigInt` cents.** Half-up rounding at every computed line is easy to prove, and there's no dependency (spec C-8). Rejected: `decimal.js` (an extra dependency for about 60 lines of code).
- **Hand-written service worker, no Workbox or `vite-plugin-pwa`.** The app shell is a handful of files. A hand-written worker also gives full control over never caching Firestore traffic and over update checks (AC-17). Rejected: Workbox (large, and the app doesn't need its features).
- **Preact, not hand-rolled DOM or React.** About 4 KB. It renders through DOM calls, with no `innerHTML`, so `require-trusted-types-for 'script'` works (spec m7).
- **In-memory screen routing, no URL routing.** The URL fragment holds the secret and GitHub Pages can't serve deep paths on refresh. Screen state lives in memory and in `history.state`, never in the URL. So the address bar stays clean.
- **App-level outbox plus Firestore's own cache.** Spec AC-14 requires it, because the SDK's queue gives no rejection callback after a restart (rev-3 review M1).
- **`firebase-tools` is used only for the emulator and rules tests.** Rules and hosting are never deployed from CI, because that would need a credential. The founder deploys rules by hand (runbook).
- **Rejected alternatives:** a Cloudflare Worker backend, Supabase, and in-app key rotation. The spec already decided these.

## Dependencies (each one is an approval gate: nothing is installed until the founder approves this plan)
| Package | Kind | Why it's needed | Used by |
|---|---|---|---|
| `firebase` (modular: `app`, `firestore`) | runtime | Firestore is the chosen backend; its offline cache and queue are the sync foundation | T8 |
| `preact` | runtime | UI rendering without `innerHTML`; 4 KB | T11–T16 |
| `qrcode-generator` | runtime | Show-QR; tiny, no dependencies | T16 |
| `jsqr` | runtime | Scan-QR; Safari on iPhone has no `BarcodeDetector` | T16 |
| `typescript`, `vite`, `vitest` | dev | Type checks, bundling, unit tests | T0 |
| `fake-indexeddb` | dev | Test the outbox without a browser | T6, T8 |
| `@playwright/test`, `@axe-core/playwright` | dev | e2e on phone-sized viewports, offline mode, request capture, contrast checks (AC-18, AC-12) | T17, T20 |
| `@firebase/rules-unit-testing`, `firebase-tools` | dev | Rules tests on the Firestore emulator. **The emulator needs Java 11 or newer**, which isn't installed on the founder's box (`java: command not found`). It's available on GitHub's Ubuntu runners and must be present in the cloud agents' environments. | T7, T20 |
| `gitleaks` | CI binary, not npm | Secret scan (AC-12, AC-19) | T0 |

Not used: any router, state library, CSS framework, icon font, analytics, Workbox, or decimal library. Any other package needs a one-line reason in the PR and the captain's OK. Lockfile committed; `npm ci` only.

## Files touched (all new; the repo has only `research/`, `specs/` and `team/` today)
- Repo root: `package.json`, `package-lock.json`, `tsconfig.json`, `vite.config.ts`, `playwright.config.ts`, `firebase.json`, `firestore.rules`, `.gitignore`, `.github/workflows/ci.yml`, `.github/workflows/pages.yml`, `.gitleaks.toml` (only if needed).
- `index.html` (CSP meta tag first in `<head>`), `public/`: `manifest.webmanifest`, `sw.js`, `frame-guard.css`, icons.
- `src/boot/`: `first.ts` (fragment capture and strip, frame-guard reveal; runs before anything else).
- `src/money/`: `cents.ts`, `feeRule.ts`, `calc.ts`, `breakeven.ts`, `validate.ts`.
- `src/config/`: `prefills.ts`, `presets.ts`, `checklists.ts`, `emissions.ts`, `limits.ts`.
- `src/domain/`: `deal.ts`, `comp.ts`, `url.ts`, `estimate.ts`, `status.ts`, `pnl.ts`, `schema.ts`.
- `src/crypto/`: `hkdf.ts`, `aead.ts`, `aad.ts`, `link.ts`, `vectors.json` (shared with the rules tests).
- `src/sync/`: `version.ts`, `hlc.ts`, `merge.ts`, `outbox.ts`, `store.ts`, `vault.ts`, `probe.ts`, `backup.ts`.
- `src/ui/`: tokens, components and one file per screen.
- `tests/`: `unit/`, `rules/`, `e2e/`, `fixtures/golden.json`, `fixtures/research.json`.
- `docs/`: `runbooks.md`, `SECURITY.md`, `DESIGN.md`, `BACKEND.md`.
- `team/TEAM.md` (reworded for this product).

## Risks and rollback
- **Nothing is live until the founder deploys.** Every task lands as a PR on its own branch into `main`. Rollback is `git revert` of the PR.
- **Pages:** turn Pages off in repo settings to take the site down.
- **Firestore:** remove the vault hash from `allowedVaults` and redeploy the rules to cut off all access. The data stays, encrypted, until the founder deletes the vault in the console.
- **Math bug:** it reaches money decisions. Golden tests (T2), the independent oracle `rev3-work/check.py`, and a human check of two real deals against the auction's own numbers (T2) are the controls.
- **Crypto or rules bug:** could lose data or expose it. The Security agent reviews T5, T7, T8 and T17; the rules and crypto share a test vector (T5, T7).
- **Trusted Types or CSP breaks the Firebase SDK in Chromium.** This is a known risk (spec m7). See the stop conditions: weakening the CSP needs the founder's OK.
- **Shared origin** (spec R-2) is accepted by the founder. Nothing in this plan changes it.
- **First push publishes things** (see gate G1).

## Tasks
Roles: B = Backend agent, D = Design agent, S = Security agent. Each task is one branch (`t<N>-<slug>`) and one PR with the done check's output pasted in. Agents never push to `main`. A task is done only when its done check exits 0 (or the human check is signed), CI is green and the captain has reviewed it.

**T0 (B) Scaffold and tooling.** ACs: none directly; it wires the AC-12 and AC-19 secret and audit commands. Deps: none. Creates the repo skeleton, scripts, `ci.yml` (typecheck, unit tests, build, `gitleaks detect`, `npm audit --audit-level=critical`), `.gitignore`. Rewords `team/TEAM.md` for this product (captain does the reword). Done: `npm ci && npm run typecheck && npm test && npm run build && npm run secrets && npm run audit` exits 0.

**T1 (B) Exact money core and fee rules.** ACs: AC-1, AC-3. Deps: T0. `cents.ts`, `feeRule.ts`: flat, percent with min and cap, and bands where each band is a rate or a flat amount, in `whole` or `marginal` mode. Half-up rounding at each computed line. Rates of 100% or more are rejected (m8). Done: `npm test -- money/feeRule` exits 0 (covers `fee_rule_eval`: flat, min, cap, whole and marginal bands, a flat top band).

**T2 (B) Calculator, break-even, golden tests.** ACs: AC-1, AC-2. Deps: T1. `calc.ts`, `breakeven.ts`, `validate.ts`, and the prefill config. Break-even is computed band by band: profit never decreases within a band, so check each band's lowest cent and each band edge (m10). It returns "n/a" when profit never stays >= 0 (m8). Fixtures `golden.json` (the spec's figures) and `research.json` (the research script's outputs, generated once by hand and frozen; CI never runs Python). Done: `npm test -- money` exits 0, which includes `calc_table` (>= 40 cases), `calc_props` (profit never decreases; ROI sign; break-even property; every price above break-even has profit >= 0, for every rule type; tax once), `golden_vermeer` (8), `golden_friend` (3), `be_low_edge`, `be_high_edge`, `be_whole_band`, `prefill_labeled`, `disclaimer_present`, `calc_offline`; and `python3 specs/v1-equipment-tracker/rev3-work/check.py` exits 0 (EXEC oracle, run by the captain). HUMAN: the founder checks one real past or live deal against an auction's own fee page.

**T3 (B) Config content: presets, checklists, emissions notices.** ACs: AC-3, AC-9, AC-10. Deps: T0. Presets for Purple Wave (flat 10%), BigIron (10%, per-lot cap) and Ritchie Bros (bands, `whole`); each has a source URL, reviewed date, and band mode. The Ritchie Bros band edges come from a search snippet only, so that preset ships as "unverified" until the founder confirms it against the source page. Hosts with per-seller fees get the "fees vary by seller" text with no preset. The generic checklist and 3 type lists, and one hedged emissions notice per machine class, each with a source and date. Preset suggestion by host is a string match only. Done: `npm test -- config` exits 0 (`preset_declares_band_mode`, `preset_stale_warns`, `preset_suggest_by_host`, `checklist_generic_present`, `checklist_by_type`, `checklist_content_has_source`, `emissions_notice_per_class`, `tamper_notice`). HUMAN: the founder reads the checklists and presets; a qualified person reviews the emissions wording before he relies on it for California.

**T4 (B) Domain logic.** ACs: AC-4 (validation and model), AC-5, AC-6, AC-7, AC-8. Deps: T1, T3. `url.ts` (validation, punycode warning), `comp.ts`, `estimate.ts`, `status.ts`, `pnl.ts`, `schema.ts`. Done: `npm test -- domain` exits 0 (`url_validate`, `comp_validation`, `no_asking_as_sold`, `estimate_from_sold`, `estimate_asking_labeled`, `estimate_never_silent`, `estimate_basis_label`, `comp_mismatch_warning`, `status_transitions`, `sold_requires_actuals`, `pnl_totals`, `variance_calc`, golden Vermeer LOW as actuals); `rg -n "puppeteer|playwright|selenium|cheerio|jsdom" src` exits 1.

**T5 (B) Crypto.** ACs: AC-12. Deps: T0. HKDF-SHA256 with labels `enc-v1` and `vault-id-v1`; AES-256-GCM with a random 96-bit IV stored as `iv || ciphertext`; AAD is a length-prefixed encoding of `vaultId, recordId, kind, schemaVersion, version, deleted` (m5); link parse and build; the vault hash is `sha256` over the UTF-8 vault-ID string, as lowercase hex (m3). `vectors.json` holds fixed vectors for HKDF, the AAD encoding, an encrypted record and the vault hash, and is shared with T7. Done: `npm test -- crypto` exits 0 (`hkdf_labels`, `aad_vector`, `decrypt_wrong_key_fails`, `metadata_tamper_detected` with each AAD field flipped and a forged tombstone, `iv_from_csprng` with no repeat in 1,000 writes, `cryptokey_not_extractable`). Security agent reviews.

**T6 (B) Version, clock, merge and outbox core (pure).** ACs: AC-14. Deps: T0, T5. `version.ts` (15-digit time, `-`, 22-char device ID; the exact regex; string compare), `hlc.ts` (persisted high-water mark), `merge.ts`, and the outbox state machine over a small storage interface: remove an item only on a server-confirmed equal version; a higher different version makes a "replaced edit"; a future-skew rejection means "check this phone's date and time", no retry. Done: `npm test -- sync/pure` exits 0 (`version_format`, `lww_newer_wins`, `lww_tie_break_deterministic`, `hlc_advances_past_seen`, `outbox_equal_version_is_success`, `outbox_offline_edit_close_reopen`, `future_skew_shows_clock_message`).

**T7 (B) Firestore rules and emulator tests.** ACs: AC-13. Deps: T5, T6. `firestore.rules`: the path `/v/{vaultId}/r/{recordId}` only; the `allowedVaults` hash list compared with `hashing.sha256(vaultId).toHexString()` (m3); get and list allowed in an allowed vault; create and update need the exact field set and types, `ct` size cap, the version regex, `updatedAt` equal to the time part of `version` and at most `request.time` + 5 min, and a strictly greater version on update; delete always denied. Done: `npm run test:rules` exits 0 (`rules_list_own_vault_ok`, `rules_unlisted_vault_denied`, `rules_no_root_list`, `rules_no_collection_group`, `rules_field_allowlist`, `rules_ct_size_cap`, `rules_future_skew_rejected`, `rules_older_or_equal_version_rejected`, `rules_tie_by_device`, `rules_delete_denied`), using the shared vault-hash vector from T5. Security agent reviews.

**T8 (B) Sync layer.** ACs: AC-14, AC-15, AC-17. Deps: T6, T7. `store.ts` (Firestore with `persistentLocalCache` and `persistentMultipleTabManager`), IndexedDB outbox, Web Locks so one tab flushes, confirmation from server snapshots only (`fromCache == false`, no pending writes), re-check on launch and reconnect, a "N changes waiting" source, the schema guard (never write over a newer `schemaVersion`, show "Update the app", keep the item), a 2,000-record cap, and a persistent-storage request. Probe (m4): one `get` after a new vault is made; if it's denied, show "Waiting for the vault to be enabled" and keep the outbox. Done: `npm run test:e2e -- sync` exits 0 on the emulator (`sync_propagates`, `lww_newer_wins`, `delete_tombstone_wins_if_newer`, `offline_rejected_write_reconciled`, `outbox_single_tab_flush`, `two_tabs_offline_queue`, `offline_crud_then_sync`, `pending_indicator`, `old_client_wont_downgrade`, `outbox_kept_until_update`, `record_cap`, `vault_not_enabled_waits`). Security agent reviews.

**T9 (B) Boot, key capture and CSP.** ACs: AC-11, AC-19. Deps: T5. `boot/first.ts` is the first module: it reads and stores the secret, derives the non-extractable key and the vault ID, and strips the fragment with `replaceState` before the Firebase SDK loads (spec C-6). `index.html` carries the exact CSP meta tag as the first element in `<head>`; no `no-referrer` policy, because the API key's referrer restriction needs the default (rev-3 review M3). `frame-guard.css` hides `html`, and the bundled script shows it only when `top === self`. With no key: "Paste your link", "Scan QR", "Start a new vault", and no Firestore contact. Done: `npm run test:e2e -- boot` exits 0 (`open_with_key`, `fragment_stripped_before_firebase`, `no_key_no_network`, `bad_key_rejected`, `paste_link_flow`, `csp_meta_first_and_exact`, `frame_buster`).

**T10 (B) Backup, restore and vault lifecycle.** ACs: AC-16, AC-20. Deps: T8, T9. `backup.ts` and `vault.ts`: export JSON; import "merge" and "restore: overwrite", where restore first re-reads the vault so the clock passes any newer versions, then writes, and offers "tombstone records not in this file" (m6); "Copy my link" with the confirm-by-pasting step; "Start a new vault" (shows the link and the hex vault hash, writes nothing); "Retire this vault" writes an authenticated `retired` record; once any phone has seen `retired`, it stays retired on that phone (m9); unsynced items are shown for re-applying. Done: `npm test -- backup` and `npm run test:e2e -- vault` exit 0 (`export_roundtrip`, `import_merge_lww`, `restore_overrides_vandal`, `first_run_forces_copy_confirm`, `export_no_network`, `retired_record_stops_writes`, `retired_shows_unsynced_edits`, `retired_is_sticky`).

**T11 (D) Design system, app shell and PWA.** ACs: AC-18. Deps: T0. Tokens, base components, mobile-first (360 px) layout, `manifest.webmanifest`, hand-written `sw.js` (app-shell cache only; never caches Firestore requests; checks for an update on every launch and offers a reload), install on Android and the iPhone Home Screen. `docs/DESIGN.md`, screenshots in the PR. Done: `npm run test:e2e -- pwa` exits 0 (`pwa_manifest_valid`, `sw_offline_shell`, `a11y_contrast`, `tap_target_size`, `update_prompt_shown`). HUMAN: the founder installs it on one iPhone and one Android phone; Design confirms no StockX marks, wordmark, signature green or layout grid.

**T12 (D) Quick-add and calculator screens.** ACs: AC-1, AC-4. Deps: T2, T4, T8, T11. Done: `npm run test:e2e -- deal` exits 0 (`quick_add_flow` at 360 px and iPhone size, counting taps outside the keyboard; `calc_offline` in the UI; `disclaimer_present` on every profit figure; `prefill_labeled`).

**T13 (D) Comps and estimate screens.** ACs: AC-6, AC-7. Deps: T4, T11, T8. Done: `npm run test:e2e -- comps` exits 0 (`comp_label_distinct`, `comp_tos_line_present`, `estimate_never_silent`, `comp_mismatch_warning`).

**T14 (D) Checklist and emissions screens.** ACs: AC-9, AC-10. Deps: T3, T11, T8. Done: `npm run test:e2e -- checklist` exits 0 (`checklist_state_persist`, `emissions_notice_shown_per_class`, `tamper_notice`).

**T15 (D) Statuses and P&L screens.** ACs: AC-8. Deps: T4, T11, T8. Done: `npm run test:e2e -- pnl` exits 0 (`status_transitions` in the UI, `sold_requires_actuals`, `pnl_totals` range filter).

**T16 (D) Settings screen: link, QR, export, import, retire, updates.** ACs: AC-11, AC-16, AC-17. Deps: T10, T11. Show-QR and Scan-QR (decoded on the device), the "Removing the Home Screen icon removes this phone's copy" note, the clipboard reminder, and the Safari storage-eviction note shown once. Done: `npm run test:e2e -- settings` exits 0 (`qr_roundtrip`, `first_run_forces_copy_confirm`, `update_prompt_shown`). HUMAN: move the link between an iPhone and an Android phone by QR and see the same data.

**T17 (S) Security review and hardening.** ACs: AC-12, AC-19. Deps: T9, T10, T12–T16. Run in a real Chromium with Trusted Types enforced: the whole app, including the Firebase SDK and the QR libraries, loads with zero CSP or Trusted Types violations. If something breaks, stop (see stop conditions); don't add a permissive default policy without the founder's OK. Adds `key_never_on_wire` (every request URL, header, body and `Referer`, plus service-worker cache keys, through a session that starts by opening `#k=`; zero hits for the secret in any encoding), `no_console_key`, `no_third_party_origins`, `xss_escape_matrix`, `firestore_payload_shape`. Writes `docs/SECURITY.md`: threat model, accepted risks R-1 and R-2 in plain words, findings and open items. Done: `npm run test:e2e -- security` and `npm run secrets` and `npm run audit` all exit 0, and `SECURITY.md` is in the PR.

**T18 (B) Runbooks, with a dry run.** ACs: AC-20. Deps: T10. `docs/runbooks.md`: (a) create the vault; (b) manual rotation in the spec's order (retire first, wait for 0 waiting changes, export, new vault, restore, remove the old vault last); and the deploy runbook below. Done: HUMAN: the founder does a dry run of (a) and (b) against the emulator and signs it; `npm run test:e2e -- vault` exits 0.

**T19 (B) Pages workflow and post-deploy smoke check.** ACs: AC-19. Deps: T0, T9. `pages.yml` builds with `--base=/resale-platform/` and deploys the static output with GitHub's own Pages actions. It uses no secrets and never touches Firebase. Adds the `deployed_sync_smoke` script and instructions: after every deploy or API-key change, both phones open the live site, one adds a test record, the other sees it, then it's tombstoned. Done: `npm run build` exits 0 and `npx vite preview --base=/resale-platform/` serves the app; HUMAN: `deployed_sync_smoke` passes on the live site after the founder-only deploy steps.

**T20 (B) Two-client end-to-end suite.** ACs: AC-14, AC-15. Deps: T8, T12. Whole-app flows on the emulator with two browser contexts: offline add, close, reopen, reconnect, and the other client sees it; a stale edit loses and stays viewable; one phone's clock is 10 minutes fast. Done: `npm run test:e2e` (everything) exits 0.

## Verify (the whole plan)
All must exit 0 on the final `main`, and the captain runs them himself before saying READY:
- `npm ci && npm run typecheck && npm test && npm run build`
- `npm run test:rules` (emulator; Java needed)
- `npm run test:e2e` (Playwright with the emulator)
- `npm run secrets` (gitleaks detect) and `npm run audit` (`npm audit --audit-level=critical`)
- `rg -n "puppeteer|playwright|selenium|cheerio|jsdom" src` exits 1
- `python3 specs/v1-equipment-tracker/rev3-work/check.py` exits 0 (independent math oracle)
- HUMAN: AC-2 real-deal check; presets and checklists read by the founder; emissions wording reviewed; install on iPhone and Android and QR move; runbook dry run; `deployed_sync_smoke` on the live site.

## Stop conditions
Stop and report to the captain instead of improvising when:
- an AC can't be met without a new dependency, a paid service, a credential, or a billing account
- the spec is wrong or missing something, or the spec's rev stops matching `ba962671dbdf` (an edit voids the approval)
- Trusted Types or the CSP would need weakening to make the Firebase SDK or a library work
- Firestore rules can't express a required check
- the emulator or Java isn't available in the agent's environment
- a task would need to fetch an auction site, or copy its content
- a golden test or `check.py` disagrees with the spec's numbers; never edit expected values to match the code
- any step would push to `main`, deploy, or publish without the founder's go-ahead
- a secret, API key, vault secret or link would be written anywhere other than the user's browser storage

## Approval gates (the founder decides before they happen)
- **G0** Approval of this plan, including the dependency table.
- **G1** First push to the public repo `FloMiami/resale-platform`. Before it, the captain lists exactly what goes public. Recommendation: spec, plan and source only; leave out `research/raw/` (saved copies of auction pages) and anything with the founder's personal details. The repo is public, so everything pushed is public.
- **G2** Launching the cloud agents on the repo.
- **G3** Anything that would attach a billing account to Firebase.

## Founder-only deploy runbook (HUMAN; detailed steps go in `docs/runbooks.md`, T18)
Only the founder can do these. The captain and the agents can't.
1. **Create a Firebase project on the free Spark plan** in his Google account. Don't add a billing account. Create a Firestore database in Standard edition and note the web-app config values (they're public by design).
2. **Restrict the browser API key** in the Google Cloud console to HTTP referrer `https://flomiami.github.io/*` (the whole origin, not a path; the default referrer policy stays). Restrict it to the Firestore API too.
3. **Enable GitHub Pages** for the repo, source set to GitHub Actions, and tick "Enforce HTTPS". Confirm there is no `FloMiami/FloMiami.github.io` repo.
4. **Make the vault.** Open the live app, tap "Start a new vault", copy and confirm the link, and read the hex vault hash it shows. Put that hash in `allowedVaults` in `firestore.rules`, then deploy the rules from the Firebase console or CLI. This step is the only way a vault becomes usable.
5. **Send the link to his friend with the QR code, not in a text.** Both phones open it.
6. **Run `deployed_sync_smoke`** (one adds a test record, the other sees it). Do it again after any API-key change.
7. **To rotate the link later:** follow runbook (b). Never delete the old vault until both phones show 0 waiting changes.

## Plan-level minors from the spec's review disposition
- m3: the vault hash is `sha256` of the UTF-8 vault-ID string, hex, compared in the rules with `hashing.sha256(vaultId).toHexString()`; one shared vector. Tasks T5, T7, T10.
- m4: probe with one `get`; if denied, show "Waiting for the vault to be enabled" and keep the outbox. T8.
- m5: length-prefixed AAD with a test vector next to the HKDF vectors. T5.
- m6: restore re-reads the vault first, then writes; offers "tombstone records not in this file". T10.
- m7 (Trusted Types half): Chromium e2e run with Trusted Types enforced; a default policy only if the founder agrees. T17. The frame-buster half is already in the spec (`html` hidden by default).
- m8: a fee band can be a rate or a flat amount; rates of 100% or more are rejected; break-even shows "n/a" when profit never stays >= 0. T1, T2.
- m9: `retired` is sticky on each phone once seen. T10. R-1 in the spec already covers that a link holder can write a newer record.
- m10: break-even is computed band by band, because profit never decreases within a band. T2.

## AC-to-task map
AC-1: T1, T2, T12 · AC-2: T2 · AC-3: T1, T3 · AC-4: T4, T12 · AC-5: T4 · AC-6: T4, T13 · AC-7: T4, T13 · AC-8: T4, T15 · AC-9: T3, T14 · AC-10: T3, T14 · AC-11: T9, T16 · AC-12: T5, T17 · AC-13: T7 · AC-14: T6, T8, T20 · AC-15: T8, T20 · AC-16: T10, T16 · AC-17: T8, T16 · AC-18: T11 · AC-19: T0, T9, T17, T19 · AC-20: T10, T18
