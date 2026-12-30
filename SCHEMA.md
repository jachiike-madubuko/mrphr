# Resume Morpher schema

Neon project `ancient-fog-93655022` (`resume-morpher`, `aws-us-west-2`), database `resume_morpher`, default branch.

The app and the Job Hunter bot share this database. Migrations live in `migrations/`. Apply them in filename order. The app also applies any pending file on first query.

Resume text is Markdown in `commits.content`. Do not hide the resume, job posting, or critic scores in opaque blobs.

Tree:

```
main (kind master)
  resume/role_{role} (kind general; UI label Role)
    resume/{company}_{role}_{YYYYMMDD} (kind job)
  resume/{company}_{role}_{YYYYMMDD} (kind job still parented to master)
```

The bot inserts role branches. The app does not invent role resume content. Jobs may stay parented to `main` until the bot reparents them.

App routes the bot can mirror with SQL:

- `POST /api/reparent` `{ "branchId", "parentBranchId" }` moves a job under master or a role and records the parent HEAD.
- `POST /api/propose` `{ "branchId", "reason", "hunks" }` or `{ "branchId", "commitId", "reason" }` opens a pending role proposal.
- `POST /api/proposal` `{ "proposalId", "accept", "note" }` accepts or rejects that proposal.
- `POST /api/pull` `{ "branchId", "hunks" }` applies accepted role hunks on an unlocked job.

## branches

One row per resume line of work. This is the resumes/branches table.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key. Seed master is `br_main`. Seed Kimpton branch is `br_kimpton_catering_20261229`. |
| `name` | text | Unique. Master is `main`. Role branches look like `resume/role_{role}`. Older role rows may still be named `resume/general_{role}`. Job branches look like `resume/{company}_{role}_{YYYYMMDD}`. |
| `parent_branch_id` | text | Parent branch. Null on `main`. A role parents to `main`. A job parents to `main` or to a role. |
| `parent_commit_id` | text | Commit the branch forked from, or the role HEAD recorded at reparent. |
| `kind` | text | `master`, `job`, or `general`. `general` is the role branch. |
| `job_title` | text | Target role. Null on master. |
| `company` | text | Target company. Null on master or a role branch. |
| `status` | text | `active` or `archived`. This is the branch lifecycle, not the job application stage. |
| `application_stage` | text | `saved`, `packet_ready`, `applied`, `interview`, `offer`, or `closed`. Default `saved`. |
| `applied_at` | date | Date the application was submitted. Null until applied. |
| `close_date` | date | Posting close date, if known. |
| `apply_url` | text | URL used to apply. |
| `next_step` | text | Short next action, such as a follow-up or interview prep. |
| `job_posting_id` | text | Optional link to `job_postings.id`. |
| `head_commit_id` | text | HEAD pointer for this branch. |
| `synced_role_commit_id` | text | Role commit this job last absorbed. Null when the job is parented to master. Set it to the role HEAD when creating or reparenting a job under a role. |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

Keep application progress in these columns. Do not put the stage in `commits.message`.

The app lists every branch on reload, including rows the bot inserts.

Pull rules:

- If a job's parent is a role and `synced_role_commit_id` is behind the role HEAD, and `application_stage` is `saved` or `packet_ready`, the job shows **Role updated - pull changes**.
- If `application_stage` is `applied`, `interview`, `offer`, or `closed`, the job is frozen. Show **sent version locked**. Do not rewrite `commits.content`.

## commits

One row per saved resume version. `content` is the full Markdown resume.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key. |
| `branch_id` | text | `branches.id`. |
| `parent_commit_id` | text | Previous commit on this branch. Null for the first commit. |
| `message` | text | Short reason for the save. |
| `author` | text | `app`, `bot`, or `user`. |
| `content` | text | Full resume Markdown. |
| `created_at` | timestamptz | |

HEAD rules the app follows on reload:

1. Read `branches.head_commit_id`.
2. If that pointer is empty, use the newest commit on the branch and write HEAD.
3. If a newer commit exists whose `parent_commit_id` is the current HEAD, move HEAD forward to the tip. A bot can insert a commit and skip the HEAD update; the next app reload still shows it.

To revert, insert a new commit and point HEAD at it. Do not move HEAD backward without a new commit.

## job_postings

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key. Seed Kimpton posting is `jp_kimpton_4497586285`. |
| `url` | text | Source URL, if any. |
| `company` | text | |
| `title` | text | Job title from the posting. |
| `raw_text` | text | Full posting text. |
| `fetched_at` | timestamptz | When the text was stored. |

## critic_runs

One row per critic pass on a commit. The five scores are columns, not a nested blob.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key. |
| `commit_id` | text | `commits.id`. |
| `pass_number` | integer | 1 for a normal save. Writer/critic loops use 1, 2, 3. |
| `approved` | boolean | |
| `factual_integrity` | integer | 0 to 100. |
| `anti_slop_compliance` | integer | 0 to 100. |
| `keyword_alignment` | integer | 0 to 100. |
| `bullet_structure` | integer | 0 to 100. |
| `ats_format` | integer | 0 to 100. |
| `feedback` | jsonb | `{ "actionable_feedback": ["..."], "writer_notes": ["..."], "llm_critic": null }` |
| `created_at` | timestamptz | |

If the bot inserts a commit with no critic row, the app scores that Markdown on reload and writes a `critic_runs` row.

## confirmed_numbers

Allowlist the critic uses. The bot can add a row after Jah confirms a figure.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key. |
| `value` | text | Token such as `117`, `100%`, `$10,000`, `twice`. |
| `meaning` | text | What the number refers to. |
| `source` | text | Where it was confirmed. |
| `confirmed_at` | date | Confirmation date when known. |

## pending_reviews

App-only working state for an unfinished morph review. The bot can ignore this table.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key. |
| `branch_id` | text | |
| `base_commit_id` | text | HEAD when the review started. |
| `proposed_content` | text | Full proposed Markdown. |
| `changes_json` | jsonb | Accept/reject hunks for the review UI. |
| `critic_json` | jsonb | Latest critic result for the proposal. |
| `fit_json` | jsonb | Fit report for the proposal. |
| `llm_passes` | jsonb | Writer/critic pass records. |
| `created_at` | timestamptz | |

## role_proposals

Job-to-role feedback. One pending row is a reviewable diff on the role branch. `pending_reviews` stays morph-only.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key. |
| `role_branch_id` | text | Role branch (`branches.kind = 'general'`). |
| `source_branch_id` | text | Job branch that proposed the change. |
| `source_commit_id` | text | Job commit that produced the proposal, if known. |
| `reason` | text | Why the job wants this on the role. |
| `proposed_content` | text | Full role Markdown if every hunk is accepted. |
| `changes_json` | jsonb | Hunks: `{ id, kind, before, after, reason, accepted }`. |
| `status` | text | `pending`, `accepted`, or `rejected`. |
| `review_note` | text | Optional note on accept or reject. |
| `created_at` | timestamptz | |
| `reviewed_at` | timestamptz | Set when accepted or rejected. |

Accepting in the app writes a new role commit with `author = 'user'` and moves the role HEAD. Rejecting only updates this row.

The app auto-inserts a pending proposal when a `user` commit on a job changes a line that also exists on the role HEAD.

## Bot insert examples

New job branch with one commit:

```sql
insert into job_postings (id, url, company, title, raw_text)
values (
  'jp_acme_1',
  'https://example.com/jobs/1',
  'Acme',
  'Catering Manager',
  'Full posting text here'
);

insert into branches (
  id, name, parent_branch_id, parent_commit_id, kind, job_title, company, status,
  application_stage, applied_at, close_date, apply_url, next_step, job_posting_id
) values (
  'br_acme_1',
  'resume/acme_catering-manager_20261229',
  'br_main',
  'c_main_seed',
  'job',
  'Catering Manager',
  'Acme',
  'active',
  'packet_ready',
  null,
  null,
  'https://example.com/jobs/1',
  'Submit the packet',
  'jp_acme_1'
);

insert into commits (id, branch_id, parent_commit_id, message, author, content)
values (
  'c_acme_1',
  'br_acme_1',
  null,
  'bot: first tailored draft',
  'bot',
  '# Jachiike Madubuko
Bozeman, MT · [phone] · [email]
'
);

update branches
set head_commit_id = 'c_acme_1', updated_at = now()
where id = 'br_acme_1';
```

Create a role branch (author `bot`). Do this after `003_role_layer.sql` is applied. The app will not invent this content.

```sql
insert into branches (
  id, name, parent_branch_id, parent_commit_id, kind, job_title, company, status, application_stage
) values (
  'br_role_night_audit',
  'resume/role_hotel-front-desk-night-audit',
  'br_main',
  'c_main_seed',
  'general',
  'Hotel front desk night audit',
  null,
  'active',
  'saved'
);

insert into commits (id, branch_id, parent_commit_id, message, author, content)
values (
  'c_role_night_audit',
  'br_role_night_audit',
  null,
  'bot: role resume for hotel front desk night audit',
  'bot',
  '# Jachiike Madubuko
Bozeman, MT · [phone] · [email]
'
);

update branches
set head_commit_id = 'c_role_night_audit', updated_at = now()
where id = 'br_role_night_audit';
```

Reparent a job branch under a role. Record the role HEAD in both `parent_commit_id` and `synced_role_commit_id`. Do not rewrite the job resume.

```sql
update branches
set parent_branch_id = 'br_role_night_audit',
    parent_commit_id = (
      select head_commit_id from branches where id = 'br_role_night_audit'
    ),
    synced_role_commit_id = (
      select head_commit_id from branches where id = 'br_role_night_audit'
    ),
    updated_at = now()
where name = 'resume/element_night-auditor_20261220';
```

Create a proposal from a job to its role:

```sql
insert into role_proposals (
  id, role_branch_id, source_branch_id, source_commit_id, reason, proposed_content, changes_json, status
) values (
  'rp_example_1',
  'br_role_night_audit',
  'br_element_night_auditor_20261220',
  'c_element_night_auditor_20261220_submitted',
  'This night-audit bullet is stronger than the role default.',
  '# full proposed role markdown',
  '[{"id":"h1","kind":"changed","before":"old role line","after":"better job line","reason":"clearer outcome","accepted":true}]'::jsonb,
  'pending'
);
```

Accept a proposal. Insert a new role commit, move HEAD, then mark the proposal accepted. Use `author = 'user'` when a person accepted it in the app. The bot may use `author = 'bot'` if it accepts on Jah's instruction.

```sql
insert into commits (id, branch_id, parent_commit_id, message, author, content)
values (
  'c_role_night_audit_p1',
  'br_role_night_audit',
  'c_role_night_audit',
  'proposal: accept from resume/element_night-auditor_20261220',
  'user',
  '# full proposed role markdown'
);

update branches
set head_commit_id = 'c_role_night_audit_p1', updated_at = now()
where id = 'br_role_night_audit';

update role_proposals
set status = 'accepted',
    review_note = 'Keep this on the role.',
    reviewed_at = now()
where id = 'rp_example_1';
```

Reject a proposal:

```sql
update role_proposals
set status = 'rejected',
    review_note = 'Keep this job-specific.',
    reviewed_at = now()
where id = 'rp_example_1';
```

After a role HEAD moves, unlocked child jobs (`saved`, `packet_ready`) whose `synced_role_commit_id` is not the new HEAD show a pull banner. Applied jobs stay frozen. After a pull, set:

```sql
update branches
set synced_role_commit_id = (
  select head_commit_id from branches where id = 'br_role_night_audit'
),
updated_at = now()
where id = 'br_kimpton_catering_20261229';
```

Add a confirmed number:

```sql
insert into confirmed_numbers (id, value, meaning, source, confirmed_at)
values ('cn_example', '12', 'new staff trained at the Courtyard since August 2025', 'Jah chat', '2026-12-29');
```

Update application stage:

```sql
update branches
set application_stage = 'applied',
    applied_at = '2026-12-26',
    next_step = 'Wait for a reply',
    updated_at = now()
where name = 'resume/acme_catering-manager_20261229';
```

Read current resume text for a branch:

```sql
select b.name, b.head_commit_id, c.author, c.message, c.content
from branches b
join commits c on c.id = b.head_commit_id
where b.name = 'resume/kimpton_catering-sales-services-manager_20261229';
```

List role children with stage:

```sql
select j.name, j.application_stage, j.company, j.job_title, j.synced_role_commit_id, r.head_commit_id as role_head
from branches j
join branches r on r.id = j.parent_branch_id
where r.kind = 'general'
order by r.name, j.name;
```
