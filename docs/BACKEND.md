# Backend

There is no server code. GitHub Pages serves the static app, and Cloud Firestore stores the ciphertext. The founder's own Firebase project runs on the free Spark plan, with no billing.

## Data model (spec C-4)
Every record is one document at `/v/{vaultId}/r/{recordId}`, with exactly these fields:

| Field | Type | Meaning |
|---|---|---|
| `kind` | string | `deal`, `comp` or `retired` |
| `schemaVersion` | int | the app schema that wrote it (currently 1) |
| `version` | string | `<15-digit ms>-<22-char device id>`, a hybrid logical clock; larger wins (last writer wins per record) |
| `updatedAt` | int | the ms part of `version`, used by the rules for the 5-minute clock check |
| `deleted` | bool | tombstone flag; documents are never deleted |
| `ct` | string | base64url(IV ‖ AES-256-GCM ciphertext) of the record body |

- `vaultId` is HKDF-SHA256(secret, label `vault-id-v1`). The AES key is HKDF-SHA256(secret, `enc-v1`), non-extractable.
- The AAD binds `vaultId`, `recordId`, `kind`, `schemaVersion`, `version` and `deleted`, so no visible field can be changed or swapped.
- Record IDs are random (16 bytes). Firestore never sees names, prices, URLs or notes.

## Rules (`firestore.rules`, spec AC-13)
- Only that one path matches: there's no root list and no collection-group query.
- A vault works only if `sha256(vaultId)`, as uppercase hex, is listed in `allowedVaults()`, with at most 2 hashes.
- Create and update need exactly the six fields with the right types, and `ct` at most 64 KiB.
- `updatedAt` must equal the version's time and be at most 5 minutes ahead of the server.
- An update needs a strictly greater `version` and a `schemaVersion` that doesn't decrease. Deletes are denied.
- Tests: `npm run test:rules` runs on the emulator (JDK 21+), with the test vault's hash put in place of the marker line in memory only.

## Client sync (spec C-5, AC-14, AC-15, AC-17)
- **Cache:** Firestore runs with `persistentLocalCache` + `persistentMultipleTabManager`. The SDK is loaded by dynamic import only after the key is captured and the fragment stripped.
- **Outbox:** each edit goes into an IndexedDB outbox (`outbox-<vaultId>`) and into the SDK's queue. An item leaves the outbox only when the **server** shows its exact version. When the server has something newer, the item becomes "replaced": it's shown with "Re-apply my edit", and nothing is dropped silently.
- **One flusher:** a Web Lock (`outbox-<vaultId>`) lets one tab flush. Other tabs learn of the result from server snapshots.
- **Guards:**
  - **clock:** a phone more than 5 minutes fast is told so, with no retry loop.
  - **update:** a record written by a newer app version is never overwritten.
  - **cap:** 2,000 records.
  - **waiting:** while a vault isn't enabled yet, the app probes every 30 s.
  - **retired:** sticky on each phone.
- **Not configured:** with `PRODUCTION_FIREBASE = null`, the app uses a local-only remote. Everything stays on the phone, and the top bar says "N saved on this phone".

## Environments
| Build | Firestore | Where |
|---|---|---|
| `npm run build` (Pages) | `PRODUCTION_FIREBASE` in `src/config/firebase.ts` (null today), host `firestore.googleapis.com` | https://flomiami.github.io/resale-platform/ |
| `npm run build:test` (e2e) | emulator `127.0.0.1:8080`, project `demo-resale` | `dist-test`, local only |
| unit and rules tests | in-memory fake / emulator `demo-resale` | local only |
