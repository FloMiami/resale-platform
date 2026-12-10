# Design

Flip Tracker is a phone-first tool. It's used at a laptop-free auction yard, often with gloves on and in bright sun. The design follows from that.

## Principles
- **The answer first.** The expected net profit is the largest thing on the deal screen, and at 360 px it sits above the fold. The disclaimer "Estimate, not a guarantee" sits under every profit figure.
- **Honest labels.** Prefilled numbers carry a `research default` tag until they're edited. Asking comps get a dashed amber tag reading "ASKING (not a sale)". Sold comps get a solid green "SOLD" tag. A suggestion always names its basis.
- **Big targets.** Every button, input, select, summary and checkbox is at least 44 × 44 px; `--tap` is 48 px. This is checked by `tap_target_size` on every screen.
- **High contrast.** It's a dark theme, and axe `color-contrast` passes on every screen (WCAG AA), checked by `a11y_contrast`.

## Tokens (`src/ui/styles.css`)
| Token | Value | Use |
|---|---|---|
| `--bg` / `--surface` / `--surface-2` | #121316 / #1c1e23 / #262930 | page, cards, controls |
| `--text` / `--muted` | #f4f1ea / #b9b4aa | body text, secondary text |
| `--accent` / `--on-accent` | #ffb020 / #121316 | primary action, brand (safety amber) |
| `--gain` / `--loss` / `--warn` | #7fe0c4 / #ff8a7a / #ffd166 | profit, loss, caution |
| `--r`, `--tap` | 14 px, 48 px | radius, minimum control height |

The amber, the dark palette, the wordmark "FLIP TRACKER" and the plain card layout are this app's own. The design uses no StockX marks, wordmark, signature green or layout grid. A human design check of that is still open (AC-18 HUMAN).

## Shell
- A sticky top bar holds the brand and the sync indicator: "All synced", "N changes waiting to sync", "Offline", or, with no Firebase project yet, "N saved on this phone".
- Three nav buttons follow: Deals, P&L and Settings. Banners sit under the nav for not-configured, waiting for the vault, the clock, update the app, retired, replaced edits, and the one-time eviction note.
- Routing uses `history.state` (`src/ui/nav.ts`), so the URL never changes and never carries the key.

## Screens
Screenshots are at 360 px, taken by `SHOTS=1 npm run test:e2e -- pwa`, in `docs/screenshots/`:
`welcome`, `home-empty`, `add`, `deal-calc`, `deal-comps`, `deal-check`, `deal-status`, `home`, `pnl`, `settings`.

## PWA
- `public/manifest.webmanifest`: standalone, with 192 and 512 icons (the 512 is maskable). An `apple-touch-icon` is included for the iOS Home Screen.
- `public/sw.js` is hand-written. It keeps a per-build shell cache and never touches cross-origin requests (Firestore). It checks for an update on every launch and offers "Reload" when a new build waits.
