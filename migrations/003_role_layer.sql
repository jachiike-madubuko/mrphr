-- Role layer: kind 'general' is the role branch in the UI.
-- Jobs may parent to master or to a role. Proposals move job edits up to a role.
-- synced_role_commit_id records the role HEAD a job last absorbed.

alter table branches add column if not exists synced_role_commit_id text;

create index if not exists branches_parent_idx on branches (parent_branch_id);
create index if not exists branches_synced_role_idx on branches (synced_role_commit_id);

create table if not exists role_proposals (
  id text primary key,
  role_branch_id text not null references branches(id) on delete cascade,
  source_branch_id text not null references branches(id) on delete cascade,
  source_commit_id text,
  reason text not null,
  proposed_content text not null,
  changes_json jsonb not null default '[]'::jsonb,
  status text not null default 'pending',
  review_note text,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz
);

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'role_proposals_status_check'
  ) then
    alter table role_proposals
      add constraint role_proposals_status_check
      check (status in ('pending', 'accepted', 'rejected'));
  end if;
end $$;

create index if not exists role_proposals_role_status_idx on role_proposals (role_branch_id, status, created_at);
create index if not exists role_proposals_source_idx on role_proposals (source_branch_id, created_at);
