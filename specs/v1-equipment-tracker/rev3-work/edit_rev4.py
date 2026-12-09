p='spec.md'; s=open(p).read()
def rep(old,new):
    global s
    assert s.count(old)==1, old[:60]; s=s.replace(old,new)
# C-5 version format
rep("each write carries `version` = zero-padded `updatedAt` (ms, from a hybrid logical clock: `max(now, highest version time seen + 1)`) + `\"-\"` + `deviceId` (a random per-device ID). Versions compare as strings, so ties break the same way on every device.",
"each write carries `version` = `updatedAt` as exactly 15 decimal digits, zero-padded (ms, from a hybrid logical clock: `max(now, highest version time seen + 1)`, with the high-water mark persisted across launches) + `\"-\"` + `deviceId` (exactly 22 base64url chars, 128 random bits, fixed per device). Format regex: `^[0-9]{15}-[A-Za-z0-9_-]{22}$`. Because the width is fixed, versions compare as plain strings, and ties break the same way on every device.")
rep("a `version` matching the C-5 format;","a `version` matching the C-5 regex `^[0-9]{15}-[A-Za-z0-9_-]{22}$`;")
# AC-14 outbox
rep("The app keeps its own outbox of pending writes in IndexedDB. When the server rejects a write as stale, the app re-reads the record, keeps the winner by C-5, keeps the losing local version as a \"replaced edit\" the user can view and re-apply, and shows \"the other phone's newer edit won\". A rejected write is never silently dropped.",
"The app keeps its own outbox of pending writes in IndexedDB. An outbox item is removed only when a server-confirmed copy of the record (not from the local cache) shows the same version; an equal version means success. If the server copy has a higher, different version, the item becomes a \"replaced edit\" the user can view and re-apply, with \"the other phone's newer edit won\". The app re-checks every outbox item against the server on every launch and every reconnect. Only one tab flushes the outbox at a time (Web Locks API or equivalent). If the server rejects a write because its time is more than 5 minutes ahead, the app doesn't retry; it shows \"Check this phone's date and time\" and keeps the item. A rejected write is never silently dropped.")
rep("`offline_rejected_write_reconciled` (the losing edit is viewable), `hlc_advances_past_seen`.",
"`offline_rejected_write_reconciled` (the losing edit is viewable), `hlc_advances_past_seen`, `outbox_offline_edit_close_reopen` (edit offline, close the app, reopen online: the edit reaches the server and leaves the outbox), `outbox_equal_version_is_success`, `outbox_single_tab_flush`, `future_skew_shows_clock_message` (no retry loop), `version_format`.")
# AC-19 frame-buster, referrer, post-deploy
rep("A bundled frame-buster (`if (top !== self) document.body.replaceChildren()`) runs first.",
"Frame-busting doesn't depend on `document.body`: a bundled stylesheet hides the `html` element by default, and a bundled script shows it only when `top === self`. Framed, the page stays blank.")
rep("restricted by HTTP referrer to `https://flomiami.github.io/resale-platform/*` in the Google Cloud console (a speed bump only).",
"restricted by HTTP referrer to `https://flomiami.github.io/*` in the Google Cloud console. The pattern is the whole origin, not a path, because browsers send only the origin as the referrer for cross-origin requests. It's a speed bump only.")
rep("Check: `csp_meta_first_and_exact`, `frame_buster`,",
"Check: `csp_meta_first_and_exact`, `frame_buster` (framed page stays hidden, top-level page shows),")
rep("HUMAN: the founder confirms the API key restriction, Enforce HTTPS, and that the `FloMiami.github.io` repo doesn't exist.",
"HUMAN: the founder confirms the API key restriction, Enforce HTTPS, and that the `FloMiami.github.io` repo doesn't exist; post-deploy check `deployed_sync_smoke`: after every deploy and after any API-key change, the live site on both phones adds a test record, sees it sync to the other phone, then tombstones it.")
# AC-20b order
old_b=s[s.index("  - **(b) Rotate manually.**"):s.index("  Check: HUMAN dry run")]
rep(old_b,"  - **(b) Rotate manually**, in this order:\n    1. In the app, \"Retire this vault\" writes an authenticated `retired` record to the old vault. Any phone that reads it stops making new edits there and shows \"This link was retired. Ask for the new link.\"\n    2. Wait until both phones show 0 waiting changes, or until each phone has shown its unsynced edits so they can be re-applied later.\n    3. Export JSON.\n    4. Create the new vault as in (a), with both hashes allowed. Force-copy and confirm the new link.\n    5. Import into the new vault with \"restore: overwrite\", and re-apply any unsynced edits from step 2.\n    6. Both phones open the new link (by QR).\n    7. Last: remove the old hash from `allowedVaults`, redeploy, and delete the old vault in the console.\n\n    Rotation stops future access only; it can't take back data someone already copied.\n")
rep("`retired_record_stops_writes`.","`retired_record_stops_writes`, `retired_shows_unsynced_edits`.")
rep("restrict its API key by referrer,","restrict its API key by referrer to `https://flomiami.github.io/*`,")
# disposition
rep("- Minors: m1 and m2 in C-8, AC-1, AC-2 (`be_whole_band`);",
"- Rev-3 review (of 85dc8a15e622): M1 fixed in AC-14 (confirm by equal server version, re-check on launch and reconnect, one tab flushes). M2 fixed in AC-20b (retire first, drain, then export and restore, remove the old vault last). M3 fixed in AC-19 (origin-wide referrer, `deployed_sync_smoke`). m1 fixed in C-5 and AC-13 (fixed format and regex). m2 fixed in AC-14 (clock message, no retry) and C-5 (HLC persisted). m7 fixed in AC-19 (frame-buster); the Trusted Types half of m7 is left for the plan. Left for the plan: m3 (exact vault-hash input and test vector), m4 (\"waiting for the vault to be enabled\" probe), m5 (AAD encoding and test vector), m6 (restore re-reads first; tombstoning extra records), m8 (flat bands; break-even \"n/a\" when none exists), m9 (`retired` stays sticky on each phone), m10 (band-by-band break-even method).\n- Rev-2 review minors: m1 and m2 in C-8, AC-1, AC-2 (`be_whole_band`);")
rep("Status: DRAFT, rev 3. Not approved. Replaces rev 2ca40c3388bf (kept at `rev3-work/spec.rev-2ca40c3388bf.md`). Folds in `review-spec.md` (review of rev 2ca40c3388bf); see \"Review disposition\".",
"Status: DRAFT, rev 4. Not approved. Replaces rev 85dc8a15e622 (kept at `rev3-work/spec.rev-85dc8a15e622.md`). Folds in the rev-3 review of 85dc8a15e622 (`review-spec.md`) and the rev-2 review of 2ca40c3388bf; see \"Review disposition\".")
rep("## Review disposition (review-spec.md, rev 2ca40c3388bf)","## Review disposition")
open(p,'w').write(s)
