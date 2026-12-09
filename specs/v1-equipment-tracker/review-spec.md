# Independent review: v1-equipment-tracker spec, rev 3

- Spec: `specs/v1-equipment-tracker/spec.md`
- Rev reviewed: **85dc8a15e622**. I recomputed it with `grep -v '^Approved:' spec.md | sha256sum | cut -c1-12` (exit 0) on Wed Dec 9 2026, ~3:35 PM CST. Editing the spec voids this review.
- Earlier reviews are kept unchanged:
  - `review-spec.rev-0368f5adda36.md`
  - `review-spec.rev-2ca40c3388bf.md`
- Reviewer: Grok Bot, in astack-write-spec Review mode. I didn't write this spec. Verdicts are my JUDGMENT unless marked EXEC. My agreeing is not approval.
- My scripts and their outputs: `review-work/golden_check_rev3.py` and `review-work/golden_check_rev3.out`. No code exists yet.
- Standard applied: proportionate for a 2-person app. A finding is a blocker or major only if it risks data loss, key leakage, or ACs that can't be built.

## 0. Verdict

**Not approvable as is.** There are no blockers. There are 3 majors, and each needs only a one- or two-sentence edit:
- M1: how outbox writes are confirmed after a restart
- M2: the order of steps in the rotation runbook
- M3: the pattern used to restrict the API key by referrer

Once those three edits are made, the spec is approvable. The minors can be handled in the plan. The math is fully verified (EXEC). Every prior blocker and major is resolved or knowingly accepted.

Counts: **0 blockers, 3 majors, 10 minors.**

## 1. Math check (EXEC)

**`review-work/golden_check_rev3.py`: exit 0.** It uses Python `decimal` with half-up rounding on each computed line. The C-8 break-even ("profit ≥ 0 at P and at every higher price") is computed band by band. It shares no code with `rev3-work/check.py` or `flip_calc.py`.

- **All 11 golden cases match to the cent:**
  - Vermeer LOW: total $11,780.52; profits $4,718.48, $6,119.48, $219.48; consignment $2,243.63 with break-even $13,859.43
  - Vermeer HIGH: tax $777.98, total $14,350.06; profits $2,148.94, $3,549.94, −$2,350.06; consignment −$325.91 with break-even $16,882.42
  - Friend (a), (b), (c): $4,163.01, $2,443.96, $411.09
  - All ROIs match.
- **`be_low_edge` / `be_high_edge`:** $13,859.43 → $0.00 and $13,859.42 → −$0.01. $16,882.42 → $0.00 and $16,882.41 → −$0.01.
- **`be_whole_band` (new):** total cost $18,200 with whole-price bands of 8% below $20,000 and 10% from $20,000. Profit at $19,999.99 is **$199.99**, at $20,000.00 is **−$200.00**, at $20,222.22 is **$0.00**, and at $20,222.21 is **−$0.01**. The C-8 break-even is **$20,222.22**. The naive first crossing would be **$19,782.61**, which is the trap the spec warns about.
- **Property sweep:** 6,000 random rules across percent, whole-band and marginal-band types. Each was checked for profit < 0 one cent below break-even and profit ≥ 0 at 40 random higher prices. **0 violations.**

## 2. Prior findings: status

| Prior (rev 2) | Status in rev 3 | Evidence |
|---|---|---|
| B1 shared origin | **Accepted by the founder (pt37u, "I trust my other sites"). The handling is correct.** R-2 accurately says the raw secret and the offline cache are readable by the other 5 same-origin sites, and that a non-extractable key doesn't help. C-1 forbids the root `FloMiami.github.io` repo. That's the right control: other sites' service workers can't control `/resale-platform/` because a service worker's scope is limited to its script's path, and Pages can't send `Service-Worker-Allowed`. One knock-on problem is in M3. | C-1 L36, C-4 L41, R-2 L106 |
| B2 rules vs sync | **Resolved.** Listing inside the vault is allowed. The version is a composite (time + device). Future skew is capped at 5 minutes. Delete is denied. There's an app outbox. One gap remains in how outbox writes are confirmed (M1). | C-5 L46, AC-13 L90, AC-14 L91 |
| M1 stranger quota | **Resolved.** A `hashing.sha256(vaultId)` allowlist, the API-key restriction, and denied-request flooding stated as an accepted risk (R-4). See M3 on the restriction pattern. | AC-13, AC-19, R-4 |
| M2 rotation | **Mostly resolved.** It's now a manual runbook with a `retired` record. The step order can still drop edits (M2 below). | AC-20b L101 |
| M3 AAD/HKDF | **Resolved.** The AAD covers vault, record ID, kind, schema, version and deleted. HKDF labels are fixed with a test vector. The IV is stored with the ciphertext. Records that fail authentication are ignored. | C-4 L40–45, AC-12 L89 |
| M4 offline / schema / restore | **Resolved.** Schema-downgrade guard, "restore: overwrite", cache configuration pinned, per-record LWW stated. | AC-15–AC-17, C-5 |
| M5 overengineering | **Resolved.** Manual rotation, one emissions notice per class, perf and 200% scaling tests dropped, stale presets only warn. Keeping Tier L is justified in L3 and I agree. | L3, AC-10, AC-3, AC-18 |
| Minors m1–m9 | Folded in as stated (C-8 "never decreases", whole/marginal bands, CSP additions, QR transfer, `ct` size cap, wider `key_never_on_wire`, record cap, non-goals). | Review disposition L119–127 |

## 3. New findings

### Majors

**M1. Outbox writes are never confirmed after a restart, so edits can be silently lost or wrongly marked "replaced".** Affects AC-14 L91, AC-15 L92.
- **Evidence:**
  - AC-14 assumes the app *sees* a rejection: "When the server rejects a write as stale, the app re-reads…".
  - But in the case that matters most (edit offline at the yard, close the app, reopen later), the Firestore SDK replays its own persisted write queue. The promise for the original write died with the old page, so the app gets no rejection callback. The SDK just rolls the write back in its cache.
  - The spec runs two queues, the app outbox and the SDK queue, and gives no rule for when an outbox item counts as done. A naive build either drops the item when the SDK accepts it locally (losing it if the server later rejects it) or never clears it.
  - There's a second way to get a false "replaced" result. The strict `version >` rule rejects an *equal* version, which happens in two cases:
    - an SDK retry after a lost acknowledgement
    - two tabs flushing the same outbox
  - In both cases the device's own edit gets shown as "replaced by the other phone".
- **Fix:** add one rule to AC-14: an outbox item is removed only when a **server-confirmed** snapshot (`fromCache == false`, no pending writes) shows that record's `version` **equal** to the item's version, which means it succeeded. If the server copy has a *different, higher* version, the item becomes a "replaced edit". Re-check on every launch and every reconnect. Flush the outbox under a Web Lock so only one tab writes. Add `outbox_reconciled_after_restart` (edit offline, close the app, server rejects the write, reopen, the edit is viewable) and `outbox_equal_version_is_success`.

**M2. The rotation runbook's step order can drop edits.** Affects AC-20b L101.
- **Evidence:** the order is export → new vault → restore → retire old vault → phones switch → remove old hash.
  - Any edit made on either phone after the export, and any edit still queued offline, lands only in the old vault.
  - Once the old hash is removed, those writes are rejected and the data is deleted in the console.
  - A phone that reads `retired` "stops writing", but the app can't cancel writes the SDK has already queued.
- **Fix:** reorder the runbook:
  1. Retire the old vault first, so both phones stop editing it.
  2. Wait until **both** phones show "0 changes waiting to sync", or until a phone shows its unsynced outbox items as "not carried over: re-apply in the new link".
  3. Export.
  4. Create the new vault and restore into it.
  5. Remove the old hash and delete the old vault last.

  Extend the `retired_record_stops_writes` test so it asserts that unsynced items are shown to the user, not dropped.

**M3. The API-key referrer pattern blocks every Firestore request.** Affects AC-19 L98, Q4 L133.
- **Evidence:**
  - AC-19 restricts the key to `https://flomiami.github.io/resale-platform/*`.
  - Firestore calls are cross-origin, and under the browser default policy (`strict-origin-when-cross-origin`) they send only `Referer: https://flomiami.github.io/`.
  - Google's API-key docs say: "Some browsers implement a referrer policy that sends only the origin URL for cross-origin requests. Users of these browsers can't use keys with page-specific URL restrictions." (https://cloud.google.com/docs/authentication/api-keys, website restrictions table).
  - As written, the app would fail to sync on first deploy. Because of B1, the path restriction also wouldn't separate this app from the other 5 sites.
- **Fix:** restrict the key to the origin (`https://flomiami.github.io/*`), or use the two-entry form the docs give for a whole host. Keep the default referrer policy; don't add `no-referrer`, which would also break the key. Add a HUMAN check that the deployed app syncs after the restriction is applied.

### Minors

| # | Where | Problem | Fix |
|---|---|---|---|
| m1 | C-5 L46, AC-13 | The zero-padding width and the device-ID length aren't fixed. String comparison is only correct with a fixed-width time and a fixed-length ID. | Use a 15-digit ms time and a 22-char base64url device ID (128 bits). The rules regex is `^[0-9]{15}-[A-Za-z0-9_-]{22}$`. Parse the time with `int(version.split('-')[0])`; that's safe because base64url IDs may contain `-` but the time comes first. |
| m2 | C-5, AC-14 | A phone whose clock is more than 5 minutes fast has every write rejected as "future", and the app can't tell that apart from a stale rejection, so it may loop. The HLC high-water mark isn't said to persist across launches. | Persist the HLC. If a write is rejected while the server copy is *older* than the write, show "Check this phone's date and time" instead of retrying. |
| m3 | AC-13, AC-20a | It doesn't say exactly what the vault-ID hash is computed over or how it's compared in rules. | Hash the UTF-8 base64url vault-ID string and compare `hashing.sha256(vaultId).toHexString()` with the hex constants (or use a bytes literal). Add one shared test vector for the app and the rules emulator. |
| m4 | AC-20a | Between "Start a new vault" and the founder deploying the hash, every write is denied, and the app may treat that as a sync failure. | Probe with one `get`. If it's denied, show "Waiting for the vault to be enabled" and keep the outbox. |
| m5 | C-4 L43 | The "canonical encoding" of the AAD isn't defined. | Length-prefix each field (or use a fixed-order JSON array of strings), and add a test vector next to `hkdf_labels`. |
| m6 | AC-16 L93 | "Restore: overwrite" beats vandal versions only if the restoring phone has first *read* them, so its HLC runs past them (they can be up to 5 minutes ahead). Records the vandal created that aren't in the file survive. | Restore re-reads the vault, then writes. Offer "tombstone records not in this file". |
| m7 | AC-19 L98 | The frame-buster `document.body.replaceChildren()` throws if it runs "first" in `<head>`, because `body` doesn't exist yet. `require-trusted-types-for 'script'` will break any bundled library that assigns `innerHTML` in Chromium. | Use `document.documentElement.replaceChildren()` (or run it at body start). Add a Chromium e2e run with Trusted Types enforced, and a default policy only if needed. |
| m8 | C-8 L51/L58 | The research's Ritchie Bros schedule has a **flat** top band ($4,125), but bands are described only as rates. There's no defined result when no break-even exists (for example, a rate of 100% or more). | Allow a band to be a rate or a flat amount. Break-even shows "n/a" when profit never stays ≥ 0, and the calculator rejects rates ≥ 100%. |
| m9 | AC-20b | A link holder can write a newer, valid version of the `retired` record that un-retires it. That's accepted under R-1, but unstated. | Treat `retired` as sticky on each phone once seen, and note it in R-1. |
| m10 | C-8 L58 | "At every higher price" isn't computable by brute force. | State that it's computed band by band, because profit never decreases within a band. That's the method my checker used. |

## 4. Founder decisions needed

None. All three majors are fixes inside the current design.
