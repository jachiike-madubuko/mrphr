# Review checklist for résumés and cover letters

Run this on every draft before Jah sees it, together with `python3 lint.py DRAFT.md --posting POSTING.txt`.
Rules are ordered with the most-repeated corrections first. The tag in brackets points to the feedback-log entry.
`lint.py` marks checks it can test. Checks marked "by hand" need a read-through.

Answer each check yes or no. Any "no" gets fixed before the draft goes to Jah.

## Most-repeated corrections first

1. [ ] Does it sound like Jah talking in an interview, with no AI phrasing, fluff, or template labels? (lint: banned words) [F02, F10, F11, F13, repeated 4x]
2. [ ] Is it tailored to this posting, and does the cover letter say how his skills match what they ask for instead of narrating what he did? (by hand) [F03, F06, F09, repeated 3x]
3. [ ] Is it concise, with nothing repeated or padded? (lint: cover length) [F03, F12]
4. [ ] Does it match the master and the gold packets in jobs, titles, dates, and bullet facts? (by hand) [F05, F06]
5. [ ] Did I check the whole draft against this list and the gold examples, so Jah is not fixing it one item at a time? (by hand) [F04, F14]

## Facts

6. [ ] Is every fact from the master, the experience bank, or something Jah confirmed? (by hand) [F01, F10 rule 6]
7. [ ] Is every number in `confirmed-numbers.md` under Allowed? (lint: numbers) [F01]
8. [ ] Are all of these left out: coffee add-ons 5.2 to 10.2, bistro +15.6%, breakfast +22.9%, checks +20.4%, closeout 67% to 94%, 19/20 onboarded, 284/144 handoffs, 674 deep-cleans? (lint: never-use list) [F01]
9. [ ] Are cash handling, cash drawers, house bank, and deposits left out? (lint: warns) [F17]
10. [ ] Is his role never escalated (no "assisted" turned into "led")? (by hand) [F10 rule 5]
11. [ ] Are gaps not claimed, such as night audit, front desk, reconciliation, Spanish, or Excel, unless Jah confirms them? (by hand) [F10 rule 6]
12. [ ] Is every missing fact marked [NEEDS_DATA: what?] and asked of Jah one question at a time, never guessed? (lint: placeholders) [F07, F10]
13. [ ] Does education read "Montana State University, Bozeman, MT — Computer Science coursework, 2013–2018", with no high school diploma? (lint: warns) [F15]

## Wording

14. [ ] Are all verbs plain (led, built, ran, shipped, fixed, cut, owned, launched)? (by hand) [F10 rule 1]
15. [ ] Are all banned words absent (spearheaded, leveraged, utilized, orchestrated, detail-oriented, results-driven, seamless, fast-paced environment, and the rest of `anti-slop-rules.md`)? (lint: banned words) [F10]
16. [ ] Does every bullet name a specific thing? (by hand) [F10 rule 2]
17. [ ] Are bullet lengths varied within each job, with no run of same-length bullets? (lint: bullet length) [F10 rule 3]
18. [ ] Does every bullet follow XYZ in one line (accomplished X, as measured by a confirmed number Y, by doing Z), with [NEEDS_DATA] where no confirmed number exists, and no "resulting in"? (lint: resulting-in, xyz-metric) [F21, replaces F10 rule 4]
19. [ ] Does every sentence pass the read-aloud test? (by hand) [F10 rule 7]
20. [ ] Does each section have one specific detail only Jah would know? (by hand) [F10 rule 8]
21. [ ] Are specific tool names (Oracle Simphony, Airtable, Sysco, Reeco, Bubble.io) used only if the posting lists them, and generic terms such as "POS" used otherwise? (lint: tool names, needs --posting) [F13]
22. [ ] Do bullets show results or proof, not just duties? (by hand) [F04, strategy]

## Format

23. [ ] Is the name "Jachiike Madubuko" only, with no "Jah"? (lint: nickname) [F08]
24. [ ] Are posting labels such as "(Part-Time)" and "listed as ..." absent? (lint: posting labels) [F13]
25. [ ] Does the résumé fit on one page, with [phone] and [email] left as placeholders in saved files? (by hand)
26. [ ] Does the layout match the gold packets (same headings, same job order, same contact line)? (by hand)
27. [ ] Is the pronoun voice consistent across the whole résumé, with no mix of third person ("on his own"), "myself", and "I"? Use one voice throughout. The gold résumés use first person ("I"); a no-pronoun, implied-first-person voice is also fine, but never mix voices in one résumé. (by hand) [F19]

## Cover letter

28. [ ] Does it state how his skills match what the employer wants, without narrating what he did? (by hand) [F03]
29. [ ] Is it formal but conversational, in short paragraphs, with no bolded bullet list? (lint: warns on bullets and bold labels) [F11]
30. [ ] Is the body about 250 words or fewer? The approved letters are 112 and 139 words. (lint: cover length) [F12]
31. [ ] Does it avoid AI tells such as "Here is how my skills match:", "listed as", and copied posting titles? (lint: warns) [F02, F13]
32. [ ] Does it follow the tool-name and label rules, the same as the résumé? (lint) [F13]

## Before sending

33. [ ] Did `lint.py` print PASS for the résumé and the cover letter?
34. [ ] Are the PDF previews checked for layout?
35. [ ] Will Jah see the exact final files before anything is submitted? [F04]
36. [ ] Does the cover letter avoid retelling the employer's day, shift, or job description (for example "The job starts with...") and then listing duties? Map his skills to what they ask for instead. (by hand) [F03, F20]
