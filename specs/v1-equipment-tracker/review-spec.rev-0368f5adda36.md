# Independent review: v1-equipment-tracker spec

- Spec: `specs/v1-equipment-tracker/spec.md`
- Rev reviewed: **0368f5adda36**. I recomputed it with `grep -v '^Approved:' spec.md | sha256sum | cut -c1-12` (exit 0) on Wed Dec 9 2026, ~10:40 AM CST, and it matches the rev I was given. Any edit to the spec voids this review.
- Reviewer: Grok Bot, in astack-write-spec Review mode. I didn't write this spec. Every verdict below is my JUDGMENT unless it's marked EXEC. My agreeing with something doesn't count as approval.
- Inputs read: the spec, `research/heavy-equipment.md`, `research/flip_calc.py`. No product code exists yet.
- My scripts and their outputs are in `review-work/`: `golden_check.py`, `research_crosscheck.py`, and their `.out` files.

## 0. Verdict

**Not approvable yet. There is one blocker (B1).** Compared with the deal-finder spec, this one is much stronger:
- the money math is now correct and every golden figure reproduces to the cent (EXEC)
- the security ACs are concrete
- 18+ removes the minor-user problems

What's left is mostly about real-world feasibility: $0 email, free-tier terms, the auctions' terms on manual copying, CARB wording, and scope.

Counts: **1 blocker, 7 majors, 16 minors.**

## 1. Math check (EXEC)

I wrote my own script in Python `decimal`, following C-8 exactly:
- half-up rounding to the cent on premium, tax, interest and selling cost
- ROI rounded half-up to 0.01%
- break-even rounded up (ceiling) to the cent

The script shares no code with `flip_calc.py`.

**`review-work/golden_check.py`: exit 0. All 11 AC-11 golden cases match the spec to the cent.**

| Case | premium | tax | interest | total cost | selling cost | profit | ROI | break-even |
|---|---|---|---|---|---|---|---|---|
| Vermeer LOW, sale 16,499 | 690.00 | 0.00 | 190.52 | 11,780.52 | 0 | 4,718.48 | 40.05% | n/a |
| Vermeer LOW, 17,900 | 690.00 | 0.00 | 190.52 | 11,780.52 | 0 | 6,119.48 | 51.95% | n/a |
| Vermeer LOW, 12,000 | 690.00 | 0.00 | 190.52 | 11,780.52 | 0 | 219.48 | 1.86% | n/a |
| Vermeer LOW, 15% consignment on 16,499 | 690.00 | 0.00 | 190.52 | 11,780.52 | 2,474.85 | 2,243.63 | 19.05% | 13,859.44 |
| Vermeer HIGH, 16,499 | 690.00 | 777.98 | 232.08 | 14,350.06 | 0 | 2,148.94 | 14.98% | n/a |
| Vermeer HIGH, 17,900 | 690.00 | 777.98 | 232.08 | 14,350.06 | 0 | 3,549.94 | 24.74% | n/a |
| Vermeer HIGH, 12,000 | 690.00 | 777.98 | 232.08 | 14,350.06 | 0 | -2,350.06 | -16.38% | n/a |
| Vermeer HIGH, 15% consignment on 16,499 | 690.00 | 777.98 | 232.08 | 14,350.06 | 2,474.85 | -325.91 | -2.27% | 16,882.43 |
| Friend (a), no tax | 1,500.00 | 0.00 | 336.99 | 20,836.99 | 0 | 4,163.01 | 19.98% | n/a |
| Friend (b), tax 10.25% | 1,500.00 | 1,691.25 | 364.79 | 22,556.04 | 0 | 2,443.96 | 10.84% | n/a |
| Friend (c), tax and $3,700 reconditioning | 1,500.00 | 1,691.25 | 397.66 | 24,588.91 | 0 | 411.09 | 1.67% | n/a |

**`review-work/research_crosscheck.py`: exit 0.** The research script (`flip_calc.py`, which uses floats) is at most **$0.01** off. All four Vermeer HIGH cases are off by $0.01 because the float tax is 777.975, which the spec rounds to 777.98. That's within AC-11's $0.02 tolerance, and AC-11 L94 already notes it.

**I found one contradiction (EXEC), listed as M1 below.** AC-10's property "break-even gives profit >= 0 and one cent lower gives profit < 0" does **not** hold under C-8's rounding:
- Vermeer LOW at 15% consignment: a sale of $13,859.43, one cent under the C-8 break-even, still gives profit **$0.00**.
- Vermeer HIGH: $16,882.42 gives **$0.00**, while break-even $16,882.43 gives $0.01.

The cause is that selling cost is rounded half-up per line, so the closed-form break-even is off by up to a cent.

C-8 otherwise checks out:
- tax is counted once
- ROI uses profit, not gross proceeds
- the buyer's resale tax stays out of the user's result
- ROI is negative if and only if profit is negative, in every golden case

## 2. Sources checked (2026-12-09)

| Source | URL | Relevant text |
|---|---|---|
| Purple Wave website terms (curl 200) | https://www.purplewave.com/auction/legal/website | "Use any manual process to monitor or copy any of the material on the Website… without our prior written consent." Also: "You must not access or use for any commercial purposes any part of the Website…" I found no clause about linking. |
| Sandhills terms of use (curl 200) | https://www.sandhills.com/info/terms-of-use | You may not "collect, copy or record our Site Information"; you may not "copy… reuse, report… or publicly display any Site Information… for public or commercial purposes, including generating any reports or aggregating any data"; you may not "take photos, screenshots"; and "benchmarking or competitive analysis". I found no clause about linking. |
| Public Surplus terms (curl 200) | https://www.publicsurplus.com/sms/login/plainTermsAndConditions | "…any robot, spider, other automatic device, or manual process to monitor or copy our web pages or the content…" |
| Ritchie Bros terms | https://www.rbauction.com/legal-policies/terms-of-service | curl got a 403. I'm relying on the research's direct read: 18+, anti-scraping. |
| CARB In-Use Off-Road regulation | https://ww2.arb.ca.gov/our-work/programs/use-road-diesel-fueled-fleets-regulation/about | It requires "a disclosure when selling vehicles", restricts adding older vehicles to fleets, and phases out the oldest engines. The program page says it applies to "self-propelled off-road diesel vehicles 25 horsepower or greater". |
| CARB applicability FAQ (Aug 2025, search result) | https://ww2.arb.ca.gov/sites/default/files/2025-09/applicabilityfaq.pdf | Equipment that isn't self-propelled is **not covered**; portable engines of 50 bhp or more fall under the Portable ATCM. Vehicles used only for personal, non-commercial purposes are exempt. |
| CARB PERP FAQ (Sept 2026, search result) | https://ww2.arb.ca.gov/sites/default/files/2026-10/PERP%20FAQ_092926.pdf | Woodchippers and tub grinders are portable equipment. Local air district permits are mandatory, and PERP registration is voluntary. |
| Vercel Hobby plan / ToS §4 (search result) | https://vercel.com/docs/plans/hobby ; https://vercel.com/legal/terms | 1M function invocations, 100 GB transfer, 4 active-CPU hours. A Hobby team can be paused for 30 days when it goes over. ToS §4: "only… for your personal or non-commercial use." |
| Cloudflare Workers pricing and limits | https://developers.cloudflare.com/workers/platform/pricing/ ; https://developers.cloudflare.com/workers/platform/limits/ | Free tier: 100,000 requests a day, **10 ms of CPU per invocation (cron included)**, **5 Cron Triggers per account**, 50 subrequests per request. Static assets are free and unlimited. |
| Supabase pricing | https://supabase.com/pricing | Free tier: 500 MB database, 5 GB egress, 1 GB storage, 50k MAU. **Paused after 1 week of inactivity.** Two projects. Daily backups are listed only for Pro and up. |
| Supabase Auth SMTP | https://supabase.com/docs/guides/auth/auth-smtp | The built-in SMTP sends **only to project team members** at **2 messages an hour** and is "not meant for production use". You need custom SMTP or a send hook. |
| Resend pricing and domains | https://resend.com/pricing ; https://resend.com/docs/dashboard/domains/introduction | Free tier: 3,000 emails a month, **100 a day**. "Resend sends emails using a domain you own (i.e., not a shared or public domain). You must add and verify at least one domain." |
| Google OAuth verification | https://support.google.com/cloud/answer/13463073 | With only non-sensitive scopes (openid, email, profile), verification is optional. Showing the app name and logo needs brand verification. |
| WebKit Web Push on iOS | https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/ | Push works only for Home Screen web apps on iOS 16.4+, the permission prompt must come from a user gesture, and no developer account is needed. |

## 3. Findings

Severity: a blocker stops approval. A major must be fixed before the plan. A minor can be fixed whenever it's convenient.

### Blocker

**B1. Magic-link email can't be sent reliably for $0 as specified.** Affects C-2 L38, C-4 L48, AC-3 L78, AC-17 L107, Q4 L134.
- **Evidence:**
  - The free senders that would carry this mail either refuse shared or public domains, or don't send to the public:
    - Resend needs a verified domain you own, and its free tier is capped at 100 emails a day.
    - Supabase's built-in SMTP sends only to team members, at 2 an hour.
  - C-2 bans a paid domain, while C-4 and AC-3 make the magic link a required sign-in path, and AC-17 uses email as the reminder fallback.
  - The spec admits this in Q4 but still requires AC-3. As written, the two requirements contradict each other.
- **Fix: the founder decides Q4 before approval.** Pick one:
  - **(a)** Allow one cost exception: a domain at roughly $10–15 a year. It also gives share links, OAuth brand verification and the PWA a stable origin. Keep AC-3 as written and send through a free tier such as Resend's.
  - **(b)** Keep strict $0. V1 signs in with Google only, and the magic link sits behind a disabled flag. AC-3 moves to "v1.1, when a domain exists". AC-17 reminders go by push only, with in-app copy saying so.

  I recommend (a). The yearly domain is far cheaper than the trust lost to "check your spam" sign-ins.

### Majors

**M1. The break-even definition contradicts AC-10's property test (EXEC).** Affects C-8 L66, AC-10 L89.
- **Evidence:** section 1. One cent below the closed-form break-even still gives $0.00 profit in both consignment cases.
- **Fix:** define break-even as "the smallest whole-cent sale price whose C-8 profit is >= $0.00", found by solving and then stepping a cent either way. Or keep the formula and weaken the property to "profit at break-even >= 0 and profit at break-even minus $0.02 < 0". Add the two EXEC cases above as named tests.

**M2. The CARB and emissions wording is wrong for several machine types in v1's scope.** Affects Context L19, AC-14 L102, AC-15 L103.
- **Evidence:**
  - The spec ties the CARB notice to "Tier 3 or older, or unknown", regardless of fuel, horsepower or whether the machine drives itself. Per CARB, the Off-Road rule covers **self-propelled diesel vehicles of 25 hp or more**.
  - Tow-behind chippers and grinders, the research's lead category, are **portable engines**. They fall under the Portable Engine ATCM (50 bhp and up), with mandatory local air district permits and optional PERP registration. A Tier-based fleet-sales notice is the wrong rule for them.
  - Bucket trucks are on-road vehicles, which California regulates under separate truck rules. The spec doesn't mention those at all, and I didn't fetch those pages.
  - Personal-use vehicles are exempt from the Off-Road rule.
  - "Restricts selling Tier 3 and older machines to California commercial fleets" is a loose summary. The rule restricts fleets from *adding* older vehicles on dates that depend on fleet size.
  - "Selling or operating it is illegal" (AC-15) is stated as legal fact.
  - Free-text make, model and notes could carry "DPF delete" or similar into share cards, even when the flag isn't set.
- **Fix:**
  1. Drive the notice from a config table keyed on (equipment class: self-propelled off-road / portable or towable / on-road truck) × fuel × hp band × "may operate or sell in CA". Each row gets its own CARB source URL and date.
  2. Word it as "may be subject to… confirm with CARB and your local air district". Have the tampering notice say "removing or disabling emissions controls may violate federal and state law".
  3. Block share cards whose text fields match a config list of tampering terms (for example "delete", "DPF off", "EGR delete", "tuned").
  4. Never use "no DEF" or "pre-emissions" wording in marketing without the word "factory".
  5. Make CARB copy review by a qualified person a **launch** gate, not just a non-blocking risk.

**M3. The no-scraping and deep-link rules aren't enough, because several auctions also ban *manual* monitoring and copying for commercial use.** Affects C-5 L49, AC-12 L98, AC-16 L106 ("watching" status), R-3 L119, R-4 L120.
- **Evidence:**
  - I found no anti-linking clause in Purple Wave, Sandhills or Public Surplus, so deep-linking with `noopener` and no framing looks fine.
  - But Purple Wave and Public Surplus prohibit any "manual process to monitor or copy". Sandhills prohibits collecting, copying or recording its information for commercial purposes, including "aggregating any data", screenshots, and "benchmarking". Purple Wave also bars commercial use of any part of its site.
  - The app's core loop is: watch a lot, type in its facts, save sold comps from these sites, and compute a commercial resale decision. That invites users to breach their own contracts with those sites, and the app is what organizes it.
  - The data is stored privately and the user typed it, which lowers the risk. But "a legal review is non-blocking" is too weak for the founder's exposure.
- **Fix:**
  1. Make a lawyer's review of the data model, the comps feature and the Terms of Use a **public-launch gate**. It doesn't need to block spec approval.
  2. In the Terms of Use, users promise to follow each source site's terms. Near the comp-entry screen, add a line: "Only record information you're allowed to record from the source site."
  3. Seed no presets or docs that point users at Sandhills or Purple Wave *results* pages as comp sources.
  4. Never put comp prices or source hosts on share cards (keep the AC-19 allowlist as it is).
  5. Keep brand names as plain text only.
  6. Ask Purple Wave and BigIron for written permission (Q2) before any marketing that names them.

**M4. The $0 hosting assumptions collide with free-tier terms and limits.** Affects C-2(a)(b)(f) L39–44, AC-17 L107, AC-19 L109, R-5 L121.
- **Evidence:**
  - **Vercel Hobby** is "personal or non-commercial use" only, and an overage pauses it for 30 days. A business-building app is a bad fit.
  - **Supabase Free** pauses after a week of inactivity, which would stop the reminders scheduler and the app, and it has no backups.
  - **Cloudflare Workers Free** has no commercial-use restriction on the pricing page. But it allows only 10 ms of CPU per invocation, cron included, and 5 cron triggers. A 1-minute cron meets AC-17's 5-minute bound. Server-side share-image rendering (AC-19) and bulk web-push encryption will likely go over 10 ms.
- **Fix:** the spec, not the plan, should name the target stack and its fit. My suggestion:
  - Cloudflare Pages for static assets and Workers for the API and a 1-minute cron
  - a free SQL database (D1, or Supabase with a documented activity source that isn't a keep-alive hack)
  - share images rendered **on the device** (canvas) and uploaded as a small file to free storage
  - push sends batched across cron ticks to stay under 10 ms each

  Add an AC that checks each server route's CPU p95 is under 8 ms in a Workers-like benchmark. Drop Vercel Hobby from consideration, or get Vercel to confirm in writing that this use is allowed.

**M5. There's no backup or restore at $0, so users' P&L history can be lost.** Affects AC-4 L79, AC-16 L106, Non-goals L32 (no export).
- **Evidence:** Supabase Free has no backups listed, and D1 recovery depends on the plan. CSV export is a non-goal, so a database loss erases every user's realized-profit history. AC-4's "backups purged within 30 days" assumes backups exist.
- **Fix:**
  - Add AC-23: a scheduled encrypted logical backup to free storage, run daily, kept for 7 days, with a test that restores it. Make the AC-4 deletion purge cover those backups.
  - Or state the no-backup risk plainly in R-5 and the Terms.
  - Consider bringing back a minimal "download my data (JSON)" feature. It's cheap, and it also helps with privacy-law requests.

**M6. Magic-link abuse can burn the free email quota and the sender's reputation.** Affects AC-3 L78, AC-6 L81, AC-21 L113.
- **Evidence:** the limits are per email (5 an hour) and per IP (20 an hour). A few IPs can spread requests across many victims' addresses and use up Resend's 100-a-day cap, which locks every user out of email sign-in and harms the domain. Supabase's own guidance names this attack and recommends CAPTCHA.
- **Fix:**
  - Add free Cloudflare Turnstile (verified on the server) before any link is sent.
  - Add a **global** daily send cap, set below the provider's cap (for example 80 a day), with a reserve kept for reminder emails.
  - Add per-destination-domain caps.
  - Send nothing to addresses that bounce or complain.
  - Tests: `magic_turnstile_required`, `magic_global_cap`, `magic_bounce_suppression`.

**M7. The scope is too big for a solo founder's v1.** Affects the Goal L9 and the AC set.
- **Evidence:**
  - The spec has 22 ACs and roughly 90 named tests.
  - It includes push plus email reminders, share cards with public token pages, a P&L with edit history, type-specific checklists covering all heavy equipment, a free-tier guard with ordered degradation, LCP budgets and accessibility.
  - The research says the product is "a notebook plus calculator" (R-10), with deals worth thousands each but few of them.
- **Fix:** cut v1 to:
  - the calculator (AC-10, AC-11), offline
  - Google sign-in (AC-2, AC-4, AC-5, AC-6)
  - deals with links (AC-7, AC-8, AC-9)
  - the comps notebook (AC-12, AC-13)
  - the generic checklist plus 2–3 equipment types (AC-14, AC-15 trimmed per M2)
  - statuses with a realized P&L, without edit history

  Defer:
  - reminders and push (AC-17, AC-18)
  - share cards (AC-19)
  - the magic link (if B1 goes with option b)
  - the full free-tier guard (keep only the hard caps)

  The founder decides. This also removes most of the free-tier risk.

### Minors

| # | Where | Problem | Fix |
|---|---|---|---|
| m1 | AC-1 L76 | With month and year only, someone born in the current month 18 years ago is 17 or 18 depending on the day, so "18y0m allowed" is ambiguous. | Rule: allowed only if (birth month + 18 years) is earlier than the current month. Test that month itself. |
| m2 | AC-3, AC-5 | "Similar timing" and "leaks nothing… timing" have no numbers. | Set a bound (for example, the difference in p95 is under 50 ms over 200 trials) and measure it in the test. |
| m3 | AC-7 L84 | It's unclear whether keystrokes count toward "8 taps". | Count only taps outside the keyboard, and state the test's typed inputs. |
| m4 | AC-8 L85 | The expected behaviour for "unicode lookalikes" isn't stated. | Store the URL, and display its host in punycode (or flag it) when it mixes scripts. |
| m5 | AC-9 L86 | Suggesting a preset by host fails for GovDeals, Public Surplus and Proxibid, where fees vary per agency or auctioneer. | Those hosts suggest "fees vary by seller: enter from lot page" with no preset. |
| m6 | C-8 L63 | Selling cost is a single percentage. Consignment schedules have tiers and caps (as premiums do), and outbound delivery or detailing isn't a line. | Reuse the premium rule engine (percent, min, cap, tiers) for consignment, and add an "other selling costs" line. |
| m7 | C-8 L65 | How ROI is rounded and displayed isn't specified. | ROI = profit / total cost, shown as a percent rounded half-up to 0.01%, as used in section 1. |
| m8 | AC-11 L95 | App CI runs a Python research script. | Freeze the script's outputs as fixture values, and don't run it in the app's pipeline. |
| m9 | AC-13 L99 | Taking low and high as the min and max of three comps ignores differences in hours, year and condition. | Show each comp's hours and year next to the suggestion, and warn when they differ by more than 30%. |
| m10 | AC-16 L106 | "Forward through that order" is ambiguous: can a deal skip a status (watching to won)? | State that skipping forward is allowed, and list the transition table. |
| m11 | AC-17 L107 | A push service accepts a message even when the device is offline, so "push delivery fails" usually can't be detected. AC-21 pausing reminder emails at 95% fails silently. | Trigger the email fallback only on 404/410 or when no subscription exists. When emails are paused, show an in-app banner. |
| m12 | AC-19 L109 | The share page exposes the user's cost and profit to anyone who has the link, and it's unclear where the image is generated and stored under free limits. | Make a 90-day default expiry plus revoke the default, show a "public link" warning, and render on the device (M4). |
| m13 | AC-21 L113 | Most free tiers have no usage API, so "reads each free-tier limit" isn't implementable as written. A Supabase inactivity pause isn't a usage threshold. | The app counts its own usage (sends, rows, requests) against the configured limits, and the plan lists which limits can't be measured. |
| m14 | C-13, AC-20 | iOS push subscriptions disappear when the Home Screen app is removed, Focus modes suppress alerts, and users in a Safari tab never get push. | Add copy for each case and an in-app "reminders status" check. |
| m15 | AC-10/AC-20 | Offline, the calculator uses cached fee presets that may be stale. Non-installed Safari sites can have storage evicted after 7 days without use (Home Screen apps are exempt). | Show "presets as of DATE" offline. Treat offline caching as best-effort outside an installed PWA. |
| m16 | C-2(c) L41 | The Google consent screen left in "Testing" status caps users, and the brand name and logo need brand verification on an authorized domain. I didn't fetch the test-user cap page. | Set the plan's publishing status to "In production". Note that brand verification depends on Q4 (domain). |

## 4. What the founder needs to decide before the next rev
1. Q4: a $10–15/yr domain exception, or Google-only v1 (B1).
2. The v1 cut list (M7).
3. Hosting stack choice under M4.
4. Whether a lawyer's review gates public launch (M3, M2).
