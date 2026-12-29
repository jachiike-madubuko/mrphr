-- Resume Morpher schema. Plain tables the app and the Job Hunter bot both use.
-- Resume markdown lives in commits.content. HEAD lives in branches.head_commit_id.

create table if not exists schema_migrations (
  name text primary key,
  applied_at timestamptz not null default now()
);

create table if not exists job_postings (
  id text primary key,
  url text,
  company text,
  title text,
  raw_text text not null,
  fetched_at timestamptz not null default now()
);

create table if not exists branches (
  id text primary key,
  name text not null unique,
  parent_branch_id text references branches(id),
  parent_commit_id text,
  kind text not null check (kind in ('master', 'job', 'general')),
  job_title text,
  company text,
  status text not null default 'active' check (status in ('active', 'archived')),
  job_posting_id text references job_postings(id),
  head_commit_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists commits (
  id text primary key,
  branch_id text not null references branches(id) on delete cascade,
  parent_commit_id text,
  message text not null,
  author text not null check (author in ('app', 'bot', 'user')),
  content text not null,
  created_at timestamptz not null default now()
);

create table if not exists critic_runs (
  id text primary key,
  commit_id text not null references commits(id) on delete cascade,
  pass_number integer not null,
  approved boolean not null,
  factual_integrity integer not null,
  anti_slop_compliance integer not null,
  keyword_alignment integer not null,
  bullet_structure integer not null,
  ats_format integer not null,
  feedback jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create table if not exists confirmed_numbers (
  id text primary key,
  value text not null,
  meaning text not null,
  source text not null,
  confirmed_at date
);

create table if not exists pending_reviews (
  id text primary key,
  branch_id text not null references branches(id) on delete cascade,
  base_commit_id text not null,
  proposed_content text not null,
  changes_json jsonb not null,
  critic_json jsonb,
  fit_json jsonb,
  llm_passes jsonb,
  created_at timestamptz not null default now()
);

create index if not exists commits_branch_created_idx on commits (branch_id, created_at);
create index if not exists critic_runs_commit_pass_idx on critic_runs (commit_id, pass_number);
create index if not exists pending_reviews_branch_idx on pending_reviews (branch_id, created_at);
create index if not exists branches_kind_status_idx on branches (kind, status);
create index if not exists job_postings_url_idx on job_postings (url);
