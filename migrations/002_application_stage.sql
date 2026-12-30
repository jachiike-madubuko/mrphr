-- Application tracking lives on the branch, not in commit messages.
-- Existing rows stay valid: new columns are nullable or have a default.

alter table branches add column if not exists application_stage text not null default 'saved';
alter table branches add column if not exists applied_at date;
alter table branches add column if not exists close_date date;
alter table branches add column if not exists apply_url text;
alter table branches add column if not exists next_step text;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'branches_application_stage_check'
  ) then
    alter table branches
      add constraint branches_application_stage_check
      check (application_stage in ('saved', 'packet_ready', 'applied', 'interview', 'offer', 'closed'));
  end if;
end $$;

create index if not exists branches_application_stage_idx on branches (application_stage);

-- HEAD messages that mention applied become applied, with the date in the message.
update branches as b
set
  application_stage = 'applied',
  applied_at = coalesce(
    nullif(substring(c.message from 'applied[[:space:]]+([0-9]{4}-[0-9]{2}-[0-9]{2})'), '')::date,
    b.applied_at
  ),
  updated_at = now()
from commits as c
where c.id = b.head_commit_id
  and b.kind = 'job'
  and b.application_stage = 'saved'
  and c.message ~* 'applied';

-- Remaining job branches are packet-ready drafts.
update branches
set application_stage = 'packet_ready', updated_at = now()
where kind = 'job'
  and application_stage = 'saved';

-- Keep the posting URL as the apply URL when the branch has none yet.
update branches as b
set apply_url = p.url
from job_postings as p
where p.id = b.job_posting_id
  and b.apply_url is null
  and p.url is not null;
