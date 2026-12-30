# Resume Morpher schema

Neon project `ancient-fog-93655022` (`resume-morpher`, `aws-us-west-2`), database `resume_morpher`, default branch.

The app and the Job Hunter bot share this database. Migrations live in `migrations/`. Apply them in filename order. The app also applies any pending file on first query.

Resume text is Markdown in `commits.content`. Do not hide the resume, job posting, or critic scores in opaque blobs.

## branches

One row per resume line of work. This is the resumes/branches table.

| Column | Type | Notes |
| --- | --- | --- |
| `id` | text | Primary key. Seed master is `br_main`. Seed Kimpton branch is `br_kimpton_catering_20261229`. |
| `name` | text | Unique. Master is `main`. Job branches look like `resume/{company}_{role}_{YYYYMMDD}`. General-role branches look like `resume/general_{role}`. |
| `parent_branch_id` | text | Parent branch. Null on `main`. |
| `parent_commit_id` | text | Commit the branch forked from. |
| `kind` | text | `master`, `job`, or `general`. |
| `job_title` | text | Target role. Null on master. |
| `company` | text | Target company. Null on master or a general-role branch. |
| `status` | text | `active` or `archived`. This is the branch lifecycle, not the job application stage. |
| `application_stage` | text | `saved`, `packet_ready`, `applied`, `interview`, `offer`, or `closed`. Default `saved`. |
| `applied_at` | date | Date the application was submitted. Null until applied. |
| `close_date` | date | Posting close date, if known. |
| `apply_url` | text | URL used to apply. |
| `next_step` | text | Short next action, such as a follow-up or interview prep. |
| `job_posting_id` | text | Optional link to `job_postings.id`. |
| `head_commit_id` | text | HEAD pointer for this branch. |
| `created_at` | timestamptz | |
| `updated_at` | timestamptz | |

Keep application progress in these columns. Do not put the stage in `commits.message`.

The app lists every branch on reload, including rows the bot inserts.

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
