# Security

Scope: v1 equipment flip tracker, a static PWA on GitHub Pages with an optional Firestore sync. Spec ACs: AC-11, AC-12, AC-13, AC-19.
Review: an adversarial pass (plan T17) against the running app, the Firestore emulator and the production build. Every claim below has a test named next to it.

## What we protect, and from whom
| Asset | Where it lives | Threat |
|---|---|---|
| The vault secret (256-bit, the `#k=` link) | the link; this origin's `localStorage` (`vault.secret`) | network observers, Google/Firestore, logs, other sites |
| Deal, comp and P&L data | IndexedDB (decrypted state, outbox); Firestore (AES-256-GCM ciphertext only) | Google/Firestore, anyone who knows the vault ID, network |
| Integrity of records | AEAD with AAD binding vaultId, recordId, kind, schemaVersion, version, deleted | tampering, swapping or replaying documents |

**Out of scope, or accepted by the founder:**
- **R-1: the link is full access.** Anyone who gets the link, from a text, a screenshot, clipboard history or synced browser history, can read, change or wipe everything. There's no per-person audit. Mitigations: QR transfer, the fragment stripped at boot, reminders in the UI, and rotation (runbook b).
- **R-2: shared origin.** `flomiami.github.io` is shared with the founder's other Pages sites. A script on any of them can read `localStorage`, and so the secret. The AES key itself is non-extractable, which narrows but does not close this. Accepted on 2026-12-09.

## Controls and evidence
| Control | Where | Test |
|---|---|---|
| The secret never leaves the device: not in any URL, header, body, `Referer` or SW cache key, in any of 10 encodings | `boot/first.ts` strips `#k=` before anything else loads | `security › key_never_on_wire` |
| The fragment is stripped before the Firebase chunk or any Firestore request | `boot/first.ts`, dynamic `import('./sync/firestoreStore')` | `boot › fragment_stripped_before_firebase` |
| No key, no network: the welcome screen contacts nothing | `app.tsx` | `boot › no_key_no_network` |
| No secret in console output or errors | — | `security › no_console_key` |
| Only the app origin and Firestore are contacted | CSP `connect-src` | `security › no_third_party_origins` |
| Exact CSP meta as the first `<head>` element, with Trusted Types enforced | `index.html`, `config/csp.ts` | `boot › csp_meta_first_and_exact`, `preview` (production CSP) |
| Zero CSP / Trusted Types violations on every screen, including both QR libraries and the Firestore SDK | — | `security › no_third_party_origins + zero …`, `sync › csp_trusted_types_firestore` |
| Frame-buster: hidden unless `top === self` | `frame-guard.css`, `boot/first.ts` | `boot › frame_buster` |
| Firestore holds only the C-4 fields; no plaintext; random record IDs | `crypto/record.ts` | `security › firestore_payload_shape`, unit `crypto` |
| AEAD tamper detection (every AAD field) | `crypto/aead.ts`, `crypto/aad.ts` | unit `crypto` (flip-each-field) |
| User text renders as text (no HTML injection) | Preact text nodes only; no `dangerouslySetInnerHTML` | `security › xss_escape_matrix` (6 payloads × 8 fields, before and after sync) |
| Outbound links: http(s) only, no credentials, `noopener noreferrer` | `domain/url.ts`, `SafeLink` | `comps › link_rel_noopener`, unit `domain/url` |
| Rules: one path, listed vaults only, field allowlist, size cap, version must increase, 5-minute clock limit, no deletes, no schema downgrade | `firestore.rules` | `npm run test:rules` (13 tests) |
| Tests never touch a real project | `config/firebase.ts` | `security › test_builds_use_demo_project`, unit `config/firebase` |
| No secrets in git | — | `npm run secrets` (gitleaks) |

## Findings from this pass (all fixed)
- **F-1 (data loss, high): the SDK's own writes counted as confirmed.** Firestore overlays its queued local writes on `getDocFromServer` results and on snapshots. The engine treated an offline edit as "on the server". When the server later refused the edit (a newer version from the other phone), the edit was dropped silently instead of showing "replaced".
  - Fix: `getServer` waits for the write queue and re-reads, and snapshot documents with pending writes are ignored (`firestoreStore.ts`, `engine.ts`).
  - Test: `sync › offline_rejected_write_reconciled`.
- **F-2 (integrity, medium): schema downgrade through the SDK queue.** An item blocked with "Update the app" was still handed to the SDK's persistent queue, which sent it on the next launch.
  - Fix: only unblocked items go to the queue. The rules also refuse lowering `schemaVersion`.
  - Tests: `sync-guards › old_client_wont_downgrade + outbox_kept_until_update`, `rules_no_schema_downgrade`.
- **F-3 (availability, medium): the service worker never registered under Trusted Types.** `register()` needs a TrustedScriptURL, so offline mode silently didn't work.
  - Fix: a one-URL Trusted Types policy (`ui/sw.ts`).
  - Test: `sync › csp_trusted_types_firestore`, `pwa › sw_offline_shell`.
- **F-4 (availability, medium): the offline shell was missing its scripts.** Module scripts carry an `Origin` header, and the precache didn't, so `Vary` made every cache lookup miss.
  - Fix: `ignoreVary` (`public/sw.js`).
  - Test: `pwa › sw_offline_shell`, `preview`.
- **F-5 (low): test-only values in the production bundle.** The emulator host and the demo project ID were compiled into the production bundle, though they were never used there.
  - Fix: compile-time guard (`config/firebase.ts`, `vite.config.ts`). `scripts/deploy-pages.sh` refuses to publish a bundle containing `__engine` or `127.0.0.1:8080`.
- **F-6 (low, UX integrity): typed calculator input was wiped by sync.** The local copy and the synced copy of a record differed in shape, so the synced copy reset the form while the user was typing.
  - Fix: the engine stores sanitized bodies, and the form only adopts remote changes while nothing is being typed.
  - Test: `deal › disclaimer_present`.

- **F-7 (low, layout): long text broke the 360 px layout.** Long unbroken text, such as a pasted payload, a serial number or a link, widened the layout and covered buttons.
  - Fix: `overflow-wrap: anywhere` and `minmax(0, 1fr)` grids.
  - Test: `security › xss_escape_matrix` asserts no horizontal overflow.
- **F-8 (integrity, medium): a rotation restore retired the new vault.** The export taken in runbook (b) step 3 contains the old vault's `retired` marker, and restoring or merging it would have retired the new vault at once.
  - Fix: restore and merge skip `retired` records (`engine.ts`).
  - Test: `vault › runbook (b)`.

## Open items and residual risk
1. **No `frame-ancestors` and no response headers.** GitHub Pages can't set headers, and a `<meta>` CSP can't carry `frame-ancestors`. The JS frame-buster plus CSS hiding is the control. A framed copy shows nothing, but it still loads.
2. **A vault-ID holder can vandalize.** Anyone who learns the vault ID (it's derived from the secret, so in practice someone with the link) can write junk that fails authentication, or tombstones. The app ignores junk and keeps the last good copy. Restore (runbook) rewrites from a backup. Rotation is the fix for a leaked link.
3. **The 2,000-record cap is client-side.** Someone with the link could exceed it. That's covered by R-1.
4. **`npm audit`** reports moderate and high advisories in dev-only tooling (firebase-tools, the emulator). None are critical, and none ship in the bundle. The gate is `--audit-level=critical`.
5. **HUMAN:** the founder should review R-1 and R-2 again before adding a third person.
