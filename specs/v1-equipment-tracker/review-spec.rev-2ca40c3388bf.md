# Independent review: v1-equipment-tracker spec, rev 2

- Spec: `specs/v1-equipment-tracker/spec.md`
- Rev reviewed: **2ca40c3388bf**. I recomputed it with `grep -v '^Approved:' spec.md | sha256sum | cut -c1-12` (exit 0) on Wed Dec 9 2026, ~12:45 PM CST. Editing the spec voids this review.
- The previous review (of rev 0368f5adda36) is kept unchanged at `review-spec.rev-0368f5adda36.md`.
- Reviewer: Grok Bot, in astack-write-spec Review mode. I did not write this spec. Verdicts are JUDGMENT unless they are marked EXEC. My agreement is not approval.
- Code: none exists yet. My scripts and their outputs are in `review-work/`: `golden_check_rev2.py`, `monotonic_check.py` and the `.out` files.

## 0. Verdict

**Not approvable. There are 2 blockers.** Both are in the access and sync design, not the math:
- **B1:** the chosen origin is shared with five other sites.
- **B2:** the Firestore rules contradict the sync ACs.

The math is right: every golden figure and both new break-even edges reproduce (EXEC). The scope cut is a real improvement.

Counts: **2 blockers, 5 majors, 9 minors.**

## 1. Math check (EXEC)

**`review-work/golden_check_rev2.py`, exit 0.** It uses Python `decimal`, applies C-8's half-up rounding on every computed line, and finds break-even as the smallest whole cent with profit ≥ $0.00 (solve, then step). It shares no code with the spec author's `rev2-work/breakeven.py` or with `flip_calc.py`.

| Case | total cost | profit | ROI | break-even |
|---|---|---|---|---|
| Vermeer LOW at 16,499 / 17,900 / 12,000 | 11,780.52 | 4,718.48 / 6,119.48 / 219.48 | 40.05% / 51.95% / 1.86% | n/a |
| Vermeer LOW, 15% consignment on 16,499 (selling cost 2,474.85) | 11,780.52 | 2,243.63 | 19.05% | **13,859.43** |
| Vermeer HIGH at 16,499 / 17,900 / 12,000 (tax 777.98, interest 232.08) | 14,350.06 | 2,148.94 / 3,549.94 / -2,350.06 | 14.98% / 24.74% / -16.38% | n/a |
| Vermeer HIGH, 15% consignment on 16,499 | 14,350.06 | -325.91 | -2.27% | **16,882.42** |
| Friend (a) / (b) / (c) | 20,836.99 / 22,556.04 / 24,588.91 | 4,163.01 / 2,443.96 / 411.09 | 19.98% / 10.84% / 1.67% | n/a |
| `be_low_edge` | n/a | profit at 13,859.43 = 0.00; at 13,859.42 = -0.01 | n/a | OK |
| `be_high_edge` | n/a | profit at 16,882.42 = 0.00; at 16,882.41 = -0.01 | n/a | OK |

- All 11 golden cases and both edge cases match the spec to the cent.
- The AC-1 break-even property ("profit at break-even ≥ 0 and at break-even − $0.01 < 0") held in a sweep of **20,000 random inputs with 0 violations**.
- The rev-1 finding M1 is fixed.

**`review-work/monotonic_check.py`, exit 0.** It found two small problems in AC-1's other property (minors m1 and m2):
- With 15% consignment, **150 of 1,000 one-cent price steps leave profit unchanged**. For example, both 13,859.43 and 13,859.44 give 0.00. "Profit rises with sale price" is false if read strictly. It is only non-decreasing.
- With a *whole-price* tier rule, profit is not monotonic at all. In a 10%→8% example it jumps from 3,000.00 at $20,000.00 to 3,400.01 at $20,000.01. In an 8%→10% example it drops from 1,400.00 to 1,000.01. "Tiers" in C-8 doesn't say whether rates apply to the whole price or only to the part above each threshold.

## 2. Sources checked (2026-12-09)

| Source | What matters |
|---|---|
| GitHub API `users/FloMiami/repos` (EXEC, curl) | **5 other repos have Pages enabled:** ATS-Roofing-Supply, Boat_Repair_Business_Website, ev-finder, float-your-boat-again., Wedding-Website. All are served at `https://flomiami.github.io/<repo>/`, the **same origin** this app would use. `https://flomiami.github.io/` itself returns 404, so no root user site exists today. None of those five home pages loaded a third-party `<script src>` when I checked. |
| https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits | "Not intended for… online business… or SaaS"; "shouldn't be used for sensitive transactions like sending passwords"; "one user or organization site for each account". |
| https://firebase.google.com/docs/firestore/pricing (updated 2026-12-08) | Free tier: 1 GiB, 50K reads/day, 20K writes/day, 20K deletes/day, 10 GiB/month egress. Backups and restore are **not free**. Every query has a minimum charge of one read. A listener disconnected for more than 30 min is re-billed as a new query. Requests denied by rules don't count toward bandwidth; the page doesn't say whether they count as reads. |
| https://firebase.google.com/docs/reference/rules/rules.hashing | Rules can call `hashing.sha256(string)`, which makes the M1 allowlist possible. |
| https://firebase.google.com/docs/firestore/manage-data/enable-offline (cited by the spec) | Offline persistence is off by default and has to be enabled. |

## 3. Findings

Severity: a blocker stops approval. A major must be fixed before the plan. A minor can be fixed whenever convenient.

### Blockers

**B1. The key's "device storage for this origin" is shared with five other sites.** Affects C-1 L34, C-5 L38, AC-11 L81, AC-12 L82, AC-15 L85.
- **Evidence (EXEC, GitHub API):** `FloMiami` already serves 5 other Pages sites from `https://flomiami.github.io`.
  - Browser storage (localStorage, IndexedDB, Cache Storage) is per origin, not per path. Any script on any of those sites can read the stored key and the Firestore offline cache, including any future XSS, dependency or third-party script.
  - This app's CSP (AC-19) doesn't apply to those pages.
  - If a `FloMiami.github.io` user-site repo is ever created, its root-scope service worker could intercept every request under `/resale-platform/`, which means it could rewrite this app's JS.
  - C-4's whole promise ("only the key in the link unlocks data") rests on the key being isolated on the device, and on this host it isn't.
- **Fix:**
  1. Host on an origin used by **this app only**. The cheapest $0 way is a new free GitHub organization (or a second account) whose `<org>.github.io` user or organization site is this app alone. GitHub allows one per account.
  2. Add a constraint: "the app's origin serves no other site, ever".
  3. Add a test that fails the release if the origin serves any other site. The repo itself can stay public.
  4. As defense in depth, keep the AES key as a **non-extractable** `CryptoKey` in IndexedDB. This doesn't stop same-origin theft of the raw link copy, so the origin fix is still required.

**B2. The Firestore rules contradict AC-14 and AC-15. As written, sync can't work and offline edits can be lost or blocked.** Affects AC-13 L83, AC-14 L84, AC-15 L85, R-5 L98.
- **Evidence:**
  - **(a)** "Rules allow get and write only." The app's own listener on `/v/{vaultId}/r` is a *list* query, so the app can't sync its own vault. Firestore treats `read` as `get` plus `list`.
  - **(b)** "An update must have a strictly greater `updatedAt`" makes the server **reject** an equal timestamp. AC-14's per-device random tie-break never gets a chance to run.
  - **(c)** The server rejects older writes rather than ignoring them. A phone's queued offline edit that has lost then fails with permission-denied, and the SDK rolls it back on that phone. That conflicts with AC-15's "loses nothing" unless the app catches it.
  - **(d)** A phone whose clock is far ahead, or any vault-ID holder, can write a huge `updatedAt` (for example the year 9999). That **permanently locks** the record: every honest later edit is rejected by the server. R-5 calls skew "visible", but this is a lockout.
  - **(e)** `write` includes `delete`, and nothing constrains deletes. Any client can hard-delete documents and skip the tombstone rule in AC-14. Yet AC-17 rotation needs deletes.
- **Fix: rewrite AC-13/14/15 as one contract.**
  1. Rules: `allow get, list` only under `/v/{vaultId}/r/{id}` (no root or collection-group match). Allow `create`/`update` only with the field allowlist.
  2. Compare a **composite version**: `updatedAt` (ms) plus `deviceId`, compared as (time, deviceId) or stored as one zero-padded string. The server enforces "strictly newer" on that pair, and the tie-break moves into it.
  3. Bound future skew on the server: `request.resource.data.updatedAt <= request.time.toMillis() + 300000`.
  4. Clients use a hybrid logical clock: `max(now, highest seen + 1)`.
  5. `allow delete: if false`, except an explicit rotation path (see M2). Use tombstones everywhere else.
  6. Keep an app-level outbox. A queued write the server rejects as stale gets re-read, merged by LWW, and the user sees "the other phone's newer edit won".
  7. Tests: `rules_list_own_vault_ok`, `rules_tie_by_device`, `rules_future_skew_rejected`, `rules_delete_denied`, `offline_rejected_write_reconciled`.

### Majors

**M1. Strangers can use up the free quota and fill storage, because any well-formed vault ID is accepted.** Affects AC-13 L83, AC-11 "Start a new vault", R-3 L96.
- **Evidence:**
  - The Firebase project ID and API key are public in the bundle and the public repo.
  - The rules accept writes to *any* vault ID of the right length and format, so a script can create unlimited junk vaults. That burns the 20K writes/day and fills the 1 GiB.
  - "Offline queueing absorbs it" only holds until the quota resets, and storage that fills up doesn't reset.
- **Fix:**
  1. Allowlist the one real vault in the rules: `hashing.sha256(vaultId) == b'<constant>'`. The vault ID is a 256-bit derivative, so publishing its SHA-256 in the public repo reveals nothing.
  2. "Start a new vault" and rotation then require the founder to update one constant and redeploy the rules. That's acceptable for 2 people and should be written into AC-11 and AC-17.
  3. Also restrict the Firebase browser API key to the app's origin by HTTP referrer in the Google Cloud console (free). It's a speed bump only, since non-browser clients can fake the referrer.
  4. R-3: note that I couldn't confirm from the pricing page whether rule-denied requests count as reads, so denied-request flooding stays an accepted risk.

**M2. Key rotation can lose data or silently drop edits.** Affects AC-17 L87.
- **Evidence:**
  - The order is "re-encrypt → count check → delete old vault → show the new link". If the app dies or the phone dies after the deletes start, before the new link is copied, the only key to the new vault is gone. That breaks R-2's "forced copy" rule.
  - A record **count** check misses corrupted or stale content.
  - The other phone, offline or online, keeps writing to the old vault during rotation and afterwards. Those edits are lost, and they also re-create documents in the deleted vault.
  - How the old phone detects "This link was rotated" isn't defined: an empty vault looks the same as a new one.
  - Rotation can't take back data a leaker has already copied. R-1 implies it limits exposure; it only limits *future* access.
- **Fix:** for 2 users, replace AC-17 with a **manual runbook**:
  1. Export JSON.
  2. Start a new vault (with M1, the founder updates the rules hash).
  3. Force-copy the new link and confirm it by re-pasting.
  4. Import.
  5. Write a `rotated` marker in the old vault, then delete it in the console.
  6. Both phones open the new link.

  If an in-app rotation is kept, it must:
  - store and force-copy the new key *first*
  - write a lock document that stops writes to the old vault
  - verify by record ID plus content hash, not count
  - write the `rotated` marker
  - only then delete
  - be idempotent and resumable

**M3. Only the record ID is authenticated. The plaintext metadata can be forged.** Affects C-4 L37, AC-12 L82.
- **Evidence:**
  - AES-GCM AAD is "the record ID" only. `updatedAt`, `deleted`, `kind`, schema version and vault ID are stored in plaintext and are not covered by any authentication.
  - Anyone holding the vault ID but not the key could flip `deleted: true` or raise `updatedAt` and vandalize data, and clients couldn't tell that from a real edit. That includes anyone with Firestore console or log access.
  - The IV's storage format and the key derivation are also unspecified.
- **Fix:**
  1. AAD = `vaultId | recordId | kind | schemaVersion | updatedAt | deviceId | deleted`.
  2. Clients **ignore** any record that fails decryption or authentication (treat it as vandalism, keep the last good local copy, show a warning). A tombstone is valid only if its ciphertext authenticates.
  3. Store `iv‖ciphertext` (12-byte random IV per write; fine here, far below 2^32 messages per key).
  4. Specify HKDF-SHA256 from the 256-bit link secret with distinct `info` labels: `"enc-v1"` gives the non-extractable AES-256-GCM key, and `"vault-id-v1"` gives the base64url vault ID.
  5. Replace the `iv_unique` 10,000-write test, which proves little for random IVs, with `iv_from_csprng` (a code check plus no-repeat in 1,000 writes) and `metadata_tamper_detected`.

**M4. Offline sync and app updates can silently lose fields or fail to restore.** Affects AC-14 L84, AC-15 L85, AC-16 L86.
- **Evidence:**
  - PWAs keep serving a cached app version. If one phone runs an older app with `schemaVersion` N while the other writes N+1, the older phone's LWW overwrite drops the new fields. Nothing forbids it.
  - Per-record LWW also throws away one person's edit when both edit *different* fields of the same deal offline. That's acceptable for 2 people, but it's not stated.
  - "Import JSON merges by AC-14 rules" means restoring a good export after vandalism *loses* to the vandal's newer timestamps, so restore fails exactly when it's needed.
  - The spec doesn't name the Firestore cache mode (`persistentLocalCache` with a multi-tab manager) or require the pending count to come from `hasPendingWrites`.
- **Fix:**
  1. A client must refuse to write a record whose stored `schemaVersion` is newer than its own, and must prompt "update the app" (with a service-worker update check on launch).
  2. Add an Import mode "restore: overwrite all with now-timestamps".
  3. State per-record (not per-field) LWW in R-5.
  4. Pin the cache configuration in C-1 or AC-15.
  5. Tests: `old_client_wont_downgrade`, `restore_overrides_vandal`, `two_tabs_offline_queue`.

**M5. The spec is still overengineered for 2 users.** Affects AC-17, AC-10, AC-18, AC-3, the Tier.
- **Evidence:**
  - In-app key rotation is the riskiest code in the spec (M2) for a rare event.
  - A CARB table keyed on class × fuel × hp band × California, with per-row sources, is a lot for two people who aren't in California.
  - LCP budgets in CI, 200% text-scaling tests, a 90-day stale-preset release gate, and "Security agent's written review" plus Tier L for a private 2-person notebook all add work.
- **Fix:**
  - Rotation becomes the manual runbook (M2).
  - AC-10 becomes one hedged notice plus links for each of the 3 launch machine classes, and the tampering warning stays.
  - Drop `perf_lcp` and the 200% scaling test (keep contrast and 44 px targets).
  - Presets older than 90 days show "unverified" without failing a release.
  - The security work goes into B1, B2, M1 and M3. That's where the risk is.

### Minors

| # | Where | Problem | Fix |
|---|---|---|---|
| m1 | AC-1 L60 `calc_props` | "Profit rises with sale price" is false when read strictly: 150 of 1,000 one-cent steps are flat (EXEC). | Say "non-decreasing". |
| m2 | C-8 L43/L49 tiers | Whole-price tiers make profit non-monotonic (EXEC: −$400 drop and +$400 jump at a threshold). "Smallest price with profit ≥ 0" may then not be where profit stays positive. | Define tiers as marginal (rate applies only to the part above each threshold), or define break-even as the smallest price from which profit stays ≥ 0 at every higher price, and add a whole-price tier test. |
| m3 | AC-19 L91 CSP meta | A meta CSP can't set `frame-ancestors` (no clickjacking defense), only applies after it's parsed, and the policy leaves out `worker-src`, `manifest-src`, `img-src`, `style-src`. | Make the meta tag the first element in `<head>`. Add `worker-src 'self'; manifest-src 'self'; img-src 'self' data:; style-src 'self'; require-trusted-types-for 'script'`. Add a small frame-bust (`if (top !== self) document.body.replaceChildren()`). Confirm the exact Firestore hosts the SDK contacts (for example `firestore.googleapis.com`) with the e2e network log, and list only those. |
| m4 | C-5, AC-11 | The key can leak in ways the referrer rule doesn't cover. Browsers never send the fragment in `Referer`, so the meta tag is redundant but harmless. The real exposure is the link text in texts and chats, clipboard history or sync (Universal Clipboard, Gboard), synced browser history (`replaceState` may not purge an already-recorded history entry), and screenshots. | Strip the fragment in the first module that runs, before Firebase loads. Clear the clipboard reminder after "Copy my link". Offer a QR code to move the link between the two phones instead of messaging it. Write these channels into R-1. |
| m5 | AC-11 L81 iOS | A Home Screen launch starts with no key, and pasting on iOS shows a permission prompt. Deleting the Home Screen icon deletes that copy's storage. | Add "Show QR" and "Scan QR", plus copy: "Removing the icon removes this phone's copy". |
| m6 | AC-13 "cap document size" | Rules can't read the whole document's size. | Cap `request.resource.data.ct.size()` (and every field's type and size) instead. |
| m7 | AC-12 `key_never_on_wire` | Good test, but it should also look in the request `Referer` and in service-worker cache keys, and it should run during first open with `#k=`. | Extend the test's scope. |
| m8 | AC-14/15 quota | Each listener reconnect after more than 30 min offline re-reads the whole vault (pricing page). That's fine for 2 people, but it's unstated. | Note it in R-6, and cap the vault at a record count well under 50K reads/day. |
| m9 | Context L19 | GitHub Pages forbids SaaS and business hosting, and the founder's goal has been to "help others make money". | Keep R-6's "must move off Pages before any public product", and make it a non-goal in writing. |

## 4. Questions for the founder before the next rev
1. Is a new free GitHub organization (or a second account) OK to get a dedicated `*.github.io` origin? (B1)
2. Is manual key rotation via export and new vault OK? (M2, M5)
3. Is it OK that only the founder can create a vault, by updating one rules hash? (M1)
