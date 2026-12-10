#!/usr/bin/env bash
# One-command redeploy of the static site to GitHub Pages (branch source: gh-pages, path /).
# It builds the production bundle locally from a clean, committed checkout of main, checks it,
# and pushes it as a new commit on gh-pages. It never touches main, never force-pushes, and never
# touches Firebase. Usage: scripts/deploy-pages.sh [--skip-ci]
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"

if [ -n "$(git status --porcelain)" ]; then echo "Working tree not clean: commit first." >&2; exit 1; fi
BRANCH=$(git rev-parse --abbrev-ref HEAD)
if [ "$BRANCH" != "main" ]; then echo "Deploy from main (on $BRANCH)." >&2; exit 1; fi
git fetch -q origin main
if [ "$(git rev-parse HEAD)" != "$(git rev-parse origin/main)" ]; then echo "Local main differs from origin/main: pull or push first." >&2; exit 1; fi
SHA=$(git rev-parse --short HEAD)

[ "${1:-}" = "--skip-ci" ] || npm ci
npm run build   # vite build --base=/resale-platform/

# Checks on what is about to go live.
grep -q 'src="/resale-platform/assets/' dist/index.html || { echo "dist/index.html is not built for /resale-platform/" >&2; exit 1; }
grep -q 'http-equiv="Content-Security-Policy"' dist/index.html || { echo "CSP meta tag missing" >&2; exit 1; }
if grep -rqs -e '__engine' -e '127.0.0.1:8080' dist; then echo "Test-only code found in the production build" >&2; exit 1; fi
test -f dist/sw.js && test -f dist/manifest.webmanifest

WT=$(mktemp -d)
trap 'git worktree remove --force "$WT" >/dev/null 2>&1 || true; rm -rf "$WT"' EXIT
if git ls-remote --exit-code --heads origin gh-pages >/dev/null 2>&1; then
  git fetch -q origin gh-pages
  git worktree add -q -B gh-pages "$WT" origin/gh-pages
else
  git worktree add -q --detach "$WT"
  git -C "$WT" checkout -q --orphan gh-pages
fi
git -C "$WT" rm -rqf --ignore-unmatch . >/dev/null
find "$WT" -mindepth 1 -maxdepth 1 ! -name .git -exec rm -rf {} +
cp -R dist/. "$WT"/
touch "$WT/.nojekyll"
git -C "$WT" add -A
if git -C "$WT" diff --cached --quiet; then echo "Nothing changed since the last deploy."; exit 0; fi
git -C "$WT" commit -qm "Deploy $SHA from main"
git -C "$WT" push -q origin gh-pages
echo "Deployed $SHA to gh-pages. Live in about a minute at https://flomiami.github.io/resale-platform/"
