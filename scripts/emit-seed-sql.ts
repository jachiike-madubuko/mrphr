import { writeFileSync } from "node:fs";
import {
  CONFIRMED_NUMBERS,
  KIMPTON_POSTING,
  KIMPTON_RESUME,
  KIMPTON_RESUME_V1,
  MASTER_RESUME,
} from "../src/data/seed-content";
import { runCritic } from "../src/lib/critic";
import { parseConfirmedNumbers } from "../src/lib/store";

function dollar(tag: string, value: string): string {
  if (value.includes(`$${tag}$`)) throw new Error(`seed text contains $${tag}$`);
  return `$${tag}$${value}$${tag}$`;
}

function criticInsert(id: string, commitId: string, critic: ReturnType<typeof runCritic>): string {
  return `insert into critic_runs (
    id, commit_id, pass_number, approved,
    factual_integrity, anti_slop_compliance, keyword_alignment, bullet_structure, ats_format, feedback
  ) values (
    '${id}', '${commitId}', 1, ${critic.approved},
    ${critic.scores.factual_integrity ?? 0},
    ${critic.scores.anti_slop_compliance ?? 0},
    ${critic.scores.keyword_alignment ?? 0},
    ${critic.scores.bullet_structure ?? 0},
    ${critic.scores.ats_format ?? 0},
    ${dollar("fb", JSON.stringify({ actionable_feedback: critic.actionable_feedback }))}::jsonb
  ) on conflict (id) do nothing`;
}

const numbers = parseConfirmedNumbers(CONFIRMED_NUMBERS);
const masterCritic = runCritic(MASTER_RESUME, "master resume inventory", MASTER_RESUME, CONFIRMED_NUMBERS);
const v1Critic = runCritic(KIMPTON_RESUME_V1, KIMPTON_POSTING, MASTER_RESUME, CONFIRMED_NUMBERS);
const v2Critic = runCritic(KIMPTON_RESUME, KIMPTON_POSTING, MASTER_RESUME, CONFIRMED_NUMBERS);

const statements: string[] = [];
for (const row of numbers) {
  statements.push(
    `insert into confirmed_numbers (id, value, meaning, source, confirmed_at) values ('${row.id}', ${dollar("v", row.value)}, ${dollar("m", row.meaning)}, ${dollar("s", row.source)}, ${row.confirmed_at ? `'${row.confirmed_at}'` : "null"}) on conflict (id) do nothing`,
  );
}
statements.push(
  `insert into job_postings (id, url, company, title, raw_text, fetched_at) values (
    'jp_kimpton_4497586285',
    'https://www.linkedin.com/jobs/view/catering-sales-services-manager-at-kimpton-hotels-restaurants-4497586285',
    'Kimpton Armory Hotel Bozeman',
    'Catering Sales & Services Manager',
    ${dollar("jd", KIMPTON_POSTING)},
    '2026-12-29T17:45:00.000Z'
  ) on conflict (id) do nothing`,
);
statements.push(
  `insert into branches (id, name, parent_branch_id, kind, job_title, company, status)
   values ('br_main','main',null,'master',null,null,'active') on conflict (id) do nothing`,
);
statements.push(
  `insert into commits (id, branch_id, parent_commit_id, message, author, content, created_at)
   values ('c_main_seed','br_main',null,'seed: import master resume','app',${dollar("md", MASTER_RESUME)},'2026-12-29T16:00:00.000Z')
   on conflict (id) do nothing`,
);
statements.push(criticInsert("cr_main_seed", "c_main_seed", masterCritic));
statements.push(`update branches set head_commit_id = 'c_main_seed', updated_at = now() where id = 'br_main'`);
statements.push(
  `insert into branches (id, name, parent_branch_id, parent_commit_id, kind, job_title, company, status, job_posting_id)
   values (
     'br_kimpton_catering_20261229',
     'resume/kimpton_catering-sales-services-manager_20261229',
     'br_main',
     'c_main_seed',
     'job',
     'Catering Sales & Services Manager',
     'Kimpton Armory Hotel Bozeman',
     'active',
     'jp_kimpton_4497586285'
   ) on conflict (id) do nothing`,
);
statements.push(
  `insert into commits (id, branch_id, parent_commit_id, message, author, content, created_at)
   values ('c_kimpton_v1','br_kimpton_catering_20261229',null,'morph: first Kimpton draft with NEEDS_DATA blanks','app',${dollar("v1", KIMPTON_RESUME_V1)},'2026-12-29T16:00:00.000Z')
   on conflict (id) do nothing`,
);
statements.push(criticInsert("cr_kimpton_v1", "c_kimpton_v1", v1Critic));
statements.push(
  `insert into commits (id, branch_id, parent_commit_id, message, author, content, created_at)
   values ('c_kimpton_latest','br_kimpton_catering_20261229','c_kimpton_v1','edit: fill confirmed Courtyard numbers and tighten skills','app',${dollar("v2", KIMPTON_RESUME)},'2026-12-29T21:00:00.000Z')
   on conflict (id) do nothing`,
);
statements.push(criticInsert("cr_kimpton_latest", "c_kimpton_latest", v2Critic));
statements.push(
  `update branches set head_commit_id = 'c_kimpton_latest', updated_at = now() where id = 'br_kimpton_catering_20261229'`,
);

writeFileSync("/tmp/resume-morpher-seed.json", JSON.stringify(statements));
console.log(`wrote ${statements.length} statements`);
console.log("master approved", masterCritic.approved, "v1", v1Critic.approved, "latest", v2Critic.approved);
console.log("confirmed", numbers.length);
