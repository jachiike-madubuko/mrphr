# Confirmed numbers allowlist

Used by `lint.py`. A number in a résumé or cover letter passes only if it is listed under **Allowed**.
Anything else is flagged so it can be checked with Jah before he sees the draft.

Built Dec 26, 2026 from:
- the two approved, submitted packets (`packets/the-lark-27054/`, `packets/hotel-equities-night-auditor/`);
- `resume/experience-bank.md`, which holds bullets copied word for word from Jah's own old résumés (his documents count as a source under his Dec 22, 2026 numbers rule);
- facts Jah confirmed in chat (team of about 16, 100% audit and health inspection, 13 years in Bozeman, MSU 2013–2018).

Note: the experience bank has no per-entry "confirmed" marks. Its entries are Jah's own documents, so they are treated as documented. Entries the bank or master marks as draft notes or conflicts are left out and listed under **Ask Jah**.

Matching rules in `lint.py`:
- Commas are ignored (3,000 = 3000). `$`, `%`, `+` and `k` are kept, so `15` and `15%` are different entries.
- Ranges count as their endpoints (20-50 needs 20 and 50).
- Calendar years (1900–2099) are skipped. So are the day and year on the cover letter date line, and street numbers and ZIP codes on address lines.
- Numbers spelled as words are checked too (two, twice, doubled, half, ...).

## Allowed

### From the approved packets and facts Jah confirmed
- 117 — rooms at the Courtyard by Marriott Bozeman (gold packets)
- 16 — team of about 16; Jah confirmed "manager of approximately 16 people"
- 100% — department scored 100% on its last audit and health inspection (Jah confirmed)
- 13 — lived in Bozeman for 13 years (Jah's own blurb, Dec 26, 2026)
- 50% — Burger King inventory management time fell 50% (gold packets, bank B-J01-02)
- 20% — Burger King drive-thru waits fell 20% (gold packets, bank B-J01-01)
- 65 — Whole Foods dairy case count, from 65 (gold packets, bank B-J02-02)
- 81 — Whole Foods dairy case count, to 81 (gold packets, bank B-J02-02)
- 10% — Whole Foods sales rose 10% in 3 months (gold packets, bank B-J02-02)
- 3 — "in 3 months" (gold packets); also "2-3 ongoing projects" (bank)
- 15% — Grizzly Pine average cart size rose 15% (gold packets, bank)
- 7 — two promotions in 7 months (gold packets, bank)
- 3,000 — over 3,000 records of personal habit data (gold packets, bank)
- two — two promotions in 7 months (gold packets)
- twice — "promoted twice in 7 months" (bank, same fact)

### Confirmed by Jah in chat, Dec 28, 2026 (Courtyard payroll)
- 16-20 — people on the tips/payroll roster (Jah, Dec 28, 2:11 PM)
- 3 hours — biweekly payroll used to take 3 hours
- 30 minutes — payroll now takes 30 minutes, mainly verifying before final approval

### Confirmed by Jah in chat and via count files, Dec 28, 2026 (Courtyard beer and wine)
- 39 — beer and wine items listed per count, low end of 39-45
- 45 — beer and wine items listed per count, high end of 39-45
- 6 — kegs on hand per count, low end of 6-11
- 11 — kegs on hand per count, high end of 6-11

### Confirmed by Jah in chat, Dec 29, 2026, 2:21 PM MT (Courtyard)
- 12 — new staff trained at the Courtyard since August 2025.
- 3-15 — catering events a month.
- 3 — low end of catering events a month (range 3-15).
- 15 — high end of catering events a month (range 3-15).
- 10 — hours a month saved by the reporting system (automated intake and dashboards).
- 2-3 — guest complaints handled a month.
- 2 — orders placed a week (twice a week).
- twice — orders placed twice a week.
- Note: 100% audit and health inspection came from keeping the team ready by making the items the team missed most often their priority. Callouts (3-4 a month): Jah says not worth a bullet; do not use.

### From Jah's own old résumés (experience bank, documented bullets)
- 20 — Grizzly Pine "20-50 customers daily" (bank)
- 50 — Grizzly Pine "20-50 customers daily"; Thiftway "50-300 customers a day" (bank)
- 300 — Thiftway "50-300 customers a day" (bank)
- 10 — Bronkens "trained 10 new employees"; DishOne "10% success rate"; WealthVest "10 hours per week" (bank)
- 15 — Bronkens "10-15 pallets/orders" (bank)
- 60 — Bronkens "60-200 items" (bank)
- 200 — Bronkens "60-200 items" (bank)
- 8+ — Bronkens "8+ hour days" (bank)
- $10,000 — No Code Apps consulting sales (bank)
- 2 — "2-3 ongoing projects" (bank)
- $50k — Cookhub funding raised (bank)
- 30 — Cookhub "pitching to over 30 entrepreneurs" (bank)
- 5 — Cookhub "5 of the first signed chef clients" (bank)
- 33% — Cookhub speed to market (bank)
- 30% — Cookhub productivity (bank)
- 2,000+ — Cookhub webinar viewers (bank)
- 20+ — Cookhub conferences and events (bank)
- 400% — 3Peat client base growth (bank)
- 500% — 3Peat company/team growth (bank)
- 85% — 3Peat close rate (bank)
- 25% — 3Peat production costs reduced (bank)
- 10+ — 3Peat referrals (bank)
- $45k — WealthVest operations cost cut per year (bank)
- 5k — WealthVest vendor lists "5k-20k contacts" (bank)
- 20k — WealthVest vendor lists "5k-20k contacts" (bank)
- 100,000+ — WealthVest marketing channels (bank)
- 15% — WealthVest ticket resolution speed; Bronkens assembly times (bank)
- $20,000 — Foundant revenue from onboarding (bank)
- 30+ — Foundant simultaneous client questions (bank)
- 10% — Foundant ticket close time; DishOne success rate (bank)
- 56 — DishOne average doors daily (bank)
- 75+ — appears in bank bullets (bank)
- doubled — Sirch "doubled productivity" (bank)

## Never use (unconfirmed)

These came from Hubert's candidate list on Dec 25, 2026 and Jah has not confirmed them. `lint.py` flags them by name.
- 5.2 — coffee flavor add-ons per 100 breakfast checks, before
- 10.2 — coffee flavor add-ons per 100 breakfast checks, after
- 15.6% — bistro sales YoY
- 22.9% — breakfast sales YoY
- 20.4% — checks YoY
- 67% — PM bartender closeout confirmation, before
- 94% — PM bartender closeout confirmation, after
- 19/20 — staff onboarded to the staff ops app
- 284 — shift handoffs logged
- 144 — daily handoffs logged
- 674 — deep-clean completions logged

Also not confirmed: cash handling, cash drawers, house bank, deposits. Jah answered "Yes, add it" on Dec 26, 2026 and then said "no wait dont". Treat cash and deposits as unconfirmed.

## Ask Jah

Left out of the allowlist because the sources conflict, the entry is a draft note, or nobody has confirmed it. `lint.py` flags these numbers if they show up.
- 50,000+ — Macro Tickets ticket prices scraped; sources conflict (100,000+ vs 50,000+).
- Bronkens training result — sources conflict: 15% reduction in assembly times vs 20% reduction in order completion times. Both values are allowed for other facts, so lint cannot tell them apart; check the claim by hand.
- Cookhub chef result — sources differ: "5 of the first signed chef clients" vs "chef acquisition +25%". 25% is allowed for the 3Peat cost cut, so check by hand.
- Morning bistro upsell program — no number, and the program itself is unconfirmed.
- Courtyard results beyond the 100% audit — none confirmed yet.
- ServSafe Manager and TIPS — certifications on record from Hubert, not yet re-confirmed by Jah for current packets.

- Dec 27, 2026: Jah confirmed WealthVest (Mar–Dec 2018) title covers both "Automation Developer" and "Salesforce Developer"; use "Automation & Salesforce Developer".

- Cookhub (Jul 2019 – Feb 2020) title: "Product Manager" (Jah confirmed Dec 27, 2026, 12:44 PM MT).

- 3Peat (Apr 2019 – Feb 2020) title: Jah chose both "Software Consultant" and "Founder & Product Manager" (Dec 27, 2026, 12:46 PM MT); use "Founder, Product Manager & Software Consultant".

- Dec 28, 2026, 7:23 PM: Beer and wine count is done once a week (Courtyard).
- Dec 28, 2026, 7:24 PM: No liquor bottle counts; only beer and wine are counted (weekly). Do not claim liquor bottle counts.
- Dec 28, 2026, 7:36 PM: Jah counts beer and wine every week to place orders, and submits one monthly inventory count. Count files (Nov 2025-Nov 2026) show 39-45 items listed per count (20-26 beer, 17-19 wine), 6-11 kegs on hand, $2,106.65-$3,460.82 on hand per monthly count (price basis cost vs. retail not yet confirmed).
