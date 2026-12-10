# Runbooks

These are short and exact. Times are America/Chicago.

Runbooks (a) and (b) are dry-run end to end against the emulator by `npm run test:e2e -- vault` (`runbook (a)` and `runbook (b)`). The founder still has to dry-run them by hand once (spec AC-20 HUMAN).

---

## Deploy runbook (founder only)
Only the founder can do steps 1–3 and 5–7. The site is already live at https://flomiami.github.io/resale-platform/ and shows "Sync isn't set up yet" until steps 1–2 are done. It works on one phone only until then.

1. **Create a Firebase project.**
   - Use the free **Spark** plan in your Google account, and **don't add a billing account**.
   - Add a **Cloud Firestore** database in **Standard edition**, in a **US location** (this can't be changed later), and start it in **production mode** (deny all).
2. **Register a web app** in the project settings. Send the four values `apiKey`, `authDomain`, `projectId` and `appId`.
   - These values are public by design, and they go into `src/config/firebase.ts` (`PRODUCTION_FIREBASE`) in a PR.
   - Then redeploy: `scripts/deploy-pages.sh` (see "Redeploy" below).
3. **Restrict the browser API key** in the Google Cloud console under APIs & Services → Credentials → the "Browser key":
   - Application restrictions: **HTTP referrers**, `https://flomiami.github.io/*`. That's the whole origin, not a path. Keep the default referrer policy.
   - API restrictions: **Cloud Firestore API** only.
4. **GitHub Pages** is already enabled: branch `gh-pages`, folder `/`, with **Enforce HTTPS** on. Confirm there's no `FloMiami/FloMiami.github.io` repo.
5. **Make the vault** with runbook (a) below.
6. **Give your friend the link by QR**, not in a text: Settings → Show QR on your phone, then Scan QR on theirs. Both phones should show the same deals.
7. **Run the smoke check** on a computer with this repo:
   ```
   VAULT_LINK='<your link>' node scripts/deployed_sync_smoke.mjs
   ```
   It must exit 0. It adds and then deletes a deal named "SMOKE TEST …". Run it again after any API-key change.
8. **To rotate the link later,** use runbook (b). Never delete the old vault until both phones show 0 waiting changes.

### Redeploy (anyone with push access)
```
git checkout main && git pull
scripts/deploy-pages.sh
```
The script builds `vite build --base=/resale-platform/` locally and checks the bundle: the base path, the CSP, and no test code. It then pushes a new commit to `gh-pages` and never touches `main`. The site updates in about a minute. Open phones offer "A new version is ready: Reload".

---

## (a) Create the vault (founder only, once)
1. Open https://flomiami.github.io/resale-platform/ on your phone and tap **Start a new vault**.
   - During a rotation, use Settings → "Retire this vault" section → **Start a new vault** instead.
2. Tap **Copy link**, save it in your password manager, and paste it back into "Paste the link". Then tap **Confirm**.
   - Nothing has been written anywhere yet.
3. Copy the **uppercase** 64-character **vault hash** shown on that screen, also shown later in Settings → Sync.
4. In `firestore.rules`, add the hash as a quoted line under the marker in `allowedVaults()`, for example `'38A0…3F09',`. Keep the marker line. Allow at most 2 hashes.
5. Deploy the rules, in the Firebase console (Firestore → Rules → paste → Publish) or with the CLI: `npx firebase deploy --only firestore:rules --project <projectId>`.
6. Within 30 seconds the app's "Waiting for the vault to be enabled" banner goes away and your changes sync.

## (b) Rotate the link manually (in this order)
1. On one phone, go to Settings → **Retire this vault**, type `RETIRE` and tap **Retire this vault**.
   - Both phones then show "This link was retired. Ask for the new link." and stop making edits.
2. Wait until **both** phones show "All synced" (0 waiting changes). Or, if a phone lists "Unsynced edits on this phone", write them down so you can re-apply them in step 5.
3. Go to Settings → **Export JSON** and keep the file private: it isn't encrypted.
4. Make the new vault as in (a) steps 1–5, from Settings → **Start a new vault**. Allow **both** the old and the new hash in `firestore.rules`, and deploy the rules.
5. On the new vault, go to Settings → **Import a file** → pick the export → type `RESTORE` → **Restore: overwrite**. Then re-apply any edits from step 2.
6. The other phone opens the new link by QR (Settings → Scan QR), or by pasting it into Settings → "Or paste a different link".
7. Last: remove the **old** hash from `firestore.rules`, redeploy the rules, and delete the old vault's documents (`/v/<old vaultId>`) in the Firebase console.

Rotation only stops future access. It can't take back data someone already copied.
