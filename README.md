# Flip Tracker (resale-platform)

A private, phone-first deal tracker and profit calculator for flipping used equipment: chippers and grinders, skid steers and CTLs, and bucket trucks. It's for two people who share one link.

**Live:** https://flomiami.github.io/resale-platform/. It shows "Sync isn't set up yet" until the founder finishes the Firebase steps in [`docs/runbooks.md`](docs/runbooks.md). Until then it works on one phone only.

- **Calculator:** exact money math (BigInt cents) for low, expected and high scenarios. It covers buyer's premium presets, tax, hauling, interest, consignment, break-even and ROI. Every figure is labeled "Estimate, not a guarantee".
- **Deals, comps, checklists and P&L:** comps are typed in by you. Nothing is fetched or scraped from auction sites.
- **Private sync:** records are encrypted on the phone (AES-256-GCM) before they reach Firestore. The key lives only in the link's `#k=` fragment, which never reaches a server.
- **Offline-first PWA:** installable on Android and on the iPhone Home Screen.

| Doc | What |
|---|---|
| [`specs/v1-equipment-tracker/spec.md`](specs/v1-equipment-tracker/spec.md), [`plan.md`](specs/v1-equipment-tracker/plan.md) | approved spec and plan (never edited) |
| [`specs/v1-equipment-tracker/deviations.md`](specs/v1-equipment-tracker/deviations.md) | where the build differs from the plan, and why |
| [`docs/runbooks.md`](docs/runbooks.md) | deploy, create the vault, rotate the link, redeploy |
| [`docs/SECURITY.md`](docs/SECURITY.md) | threat model, accepted risks, findings |
| [`docs/BACKEND.md`](docs/BACKEND.md), [`docs/DESIGN.md`](docs/DESIGN.md) | data model and rules, design system |

## Develop
Requirements: Node 24, and JDK 21+ for the Firestore emulator.
```
npm ci
npm run typecheck && npm test && npm run build
npm run test:rules        # Firestore rules on the emulator
npm run test:e2e          # Playwright (chromium, webkit, production preview) on the emulator
npm run secrets && npm run audit
scripts/deploy-pages.sh   # publish main to GitHub Pages (gh-pages branch)
```
CI workflows are staged in `docs/ci/` until they can be moved into `.github/workflows/`.
