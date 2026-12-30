import {
  CONFIRMED_NUMBERS,
  KIMPTON_POSTING,
  KIMPTON_RESUME,
  KIMPTON_RESUME_V1,
  MASTER_RESUME,
} from "../data/seed-content";
import { runCritic, type CriticResult } from "./critic";
import { sql } from "./db";
import { buildFitReport, type FitReport } from "./fit";
import { newId } from "./ids";
import type { ChangeHunk } from "./diff";
import type { LlmPassRecord } from "./morph";
import { isApplicationStage, type ApplicationStage } from "./stages";

export type BranchKind = "master" | "job" | "general";
export type CommitAuthor = "app" | "bot" | "user";
export type { ApplicationStage };

export type BranchRow = {
  id: string;
  name: string;
  parent_branch_id: string | null;
  parent_commit_id: string | null;
  parent_id: string | null;
  kind: BranchKind;
  job_title: string | null;
  role: string | null;
  company: string | null;
  status: string;
  application_stage: ApplicationStage;
  applied_at: string | null;
  close_date: string | null;
  apply_url: string | null;
  next_step: string | null;
  job_posting_id: string | null;
  head_commit_id: string | null;
  synced_role_commit_id: string | null;
  jd_text: string | null;
  jd_url: string | null;
  created_at: string;
  updated_at: string;
};

export type CommitRow = {
  id: string;
  branch_id: string;
  parent_commit_id: string | null;
  parent_id: string | null;
  message: string;
  author: CommitAuthor;
  content: string;
  critic_json: CriticResult | null;
  fit_json: FitReport | null;
  llm_passes: LlmPassRecord[] | null;
  created_at: string;
};

export type PendingRow = {
  id: string;
  branch_id: string;
  base_commit_id: string;
  proposed_content: string;
  changes_json: ChangeHunk[];
  critic_json: CriticResult | null;
  fit_json: FitReport | null;
  llm_passes: LlmPassRecord[] | null;
  created_at: string;
};

export type ConfirmedNumberRow = {
  id: string;
  value: string;
  meaning: string;
  source: string;
  confirmed_at: string | null;
};

type BranchDb = {
  id: string;
  name: string;
  parent_branch_id: string | null;
  parent_commit_id: string | null;
  kind: string;
  job_title: string | null;
  company: string | null;
  status: string;
  application_stage?: string | null;
  applied_at?: unknown;
  close_date?: unknown;
  apply_url?: string | null;
  next_step?: string | null;
  job_posting_id: string | null;
  head_commit_id: string | null;
  synced_role_commit_id?: string | null;
  created_at: unknown;
  updated_at: unknown;
  raw_text?: string | null;
  url?: string | null;
};

type CommitDb = {
  id: string;
  branch_id: string;
  parent_commit_id: string | null;
  message: string;
  author: string;
  content: string;
  created_at: unknown;
};

type CriticDb = {
  id: string;
  commit_id: string;
  pass_number: number;
  approved: boolean;
  factual_integrity: number;
  anti_slop_compliance: number;
  keyword_alignment: number;
  bullet_structure: number;
  ats_format: number;
  feedback: unknown;
};

function asJson<T>(value: unknown): T | null {
  if (value == null) return null;
  if (typeof value === "string") {
    try {
      return JSON.parse(value) as T;
    } catch {
      return null;
    }
  }
  return value as T;
}

function asIso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return String(value ?? "");
}

function asDate(value: unknown): string | null {
  if (value == null || value === "") return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const match = String(value).match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function asStage(value: string | null | undefined): ApplicationStage {
  if (value && isApplicationStage(value)) return value;
  return "saved";
}

function emptyToNull(value: string | null | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed ? trimmed : null;
}

function requireDate(value: string | null | undefined, field: string): string | null {
  const trimmed = emptyToNull(value);
  if (!trimmed) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) throw new Error(`${field} must be YYYY-MM-DD`);
  return trimmed;
}

function asKind(value: string): BranchKind {
  if (value === "master" || value === "job" || value === "general") return value;
  return "job";
}

function asAuthor(value: string): CommitAuthor {
  if (value === "app" || value === "bot" || value === "user") return value;
  return "bot";
}

function criticFromRun(run: CriticDb | undefined): CriticResult | null {
  if (!run) return null;
  const feedback = asJson<{ actionable_feedback?: string[] }>(run.feedback);
  return {
    approved: Boolean(run.approved),
    scores: {
      factual_integrity: Number(run.factual_integrity),
      anti_slop_compliance: Number(run.anti_slop_compliance),
      keyword_alignment: Number(run.keyword_alignment),
      bullet_structure: Number(run.bullet_structure),
      ats_format: Number(run.ats_format),
    },
    actionable_feedback: feedback?.actionable_feedback ?? [],
  };
}

function llmPassesFromRuns(runs: CriticDb[]): LlmPassRecord[] | null {
  const passes = runs
    .map((run) => {
      const feedback = asJson<{
        writer_notes?: string[];
        llm_critic?: CriticResult | null;
        deterministic?: CriticResult;
      }>(run.feedback);
      if (!feedback?.writer_notes && !feedback?.llm_critic && !feedback?.deterministic) return null;
      return {
        pass: Number(run.pass_number),
        writerNotes: feedback.writer_notes ?? [],
        deterministic: feedback.deterministic ?? criticFromRun(run)!,
        llmCritic: feedback.llm_critic ?? null,
      };
    })
    .filter((row): row is LlmPassRecord => row != null);
  return passes.length ? passes : null;
}

function mapBranch(row: BranchDb): BranchRow {
  return {
    id: row.id,
    name: row.name,
    parent_branch_id: row.parent_branch_id,
    parent_commit_id: row.parent_commit_id,
    parent_id: row.parent_branch_id,
    kind: asKind(row.kind),
    job_title: row.job_title,
    role: row.job_title,
    company: row.company,
    status: row.status,
    application_stage: asStage(row.application_stage),
    applied_at: asDate(row.applied_at),
    close_date: asDate(row.close_date),
    apply_url: row.apply_url ?? null,
    next_step: row.next_step ?? null,
    job_posting_id: row.job_posting_id,
    head_commit_id: row.head_commit_id,
    synced_role_commit_id: row.synced_role_commit_id ?? null,
    jd_text: row.raw_text ?? null,
    jd_url: row.url ?? null,
    created_at: asIso(row.created_at),
    updated_at: asIso(row.updated_at),
  };
}

const BRANCH_SELECT = `
  select b.*, p.raw_text, p.url
  from branches b
  left join job_postings p on p.id = b.job_posting_id
`;

export function parseConfirmedNumbers(markdown: string): ConfirmedNumberRow[] {
  const rows: ConfirmedNumberRow[] = [];
  let section = "";
  let confirmedAt: string | null = "2026-12-26";
  let index = 0;
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("#")) {
      section = line.toLowerCase();
      if (section.includes("dec 28")) confirmedAt = "2026-12-28";
      else if (section.includes("dec 29")) confirmedAt = "2026-12-29";
      else if (section.includes("allowed") || section.includes("from the approved") || section.includes("old résumés") || section.includes("old resumes")) {
        confirmedAt = "2026-12-26";
      }
      continue;
    }
    if (!section.includes("allowed") && !section.includes("from the approved") && !section.includes("confirmed by jah") && !section.includes("old résum") && !section.includes("old resume")) {
      continue;
    }
    const match = line.match(/^-\s+(.+?)\s+[—-]\s+(.+)$/);
    if (!match) continue;
    index += 1;
    rows.push({
      id: `cn_${index}`,
      value: match[1],
      meaning: match[2].trim(),
      source: section.replace(/^#+\s*/, "") || "confirmed-numbers.md",
      confirmed_at: confirmedAt,
    });
  }
  return rows;
}

export async function confirmedNumbersMarkdown(): Promise<string> {
  const rows = await sql<ConfirmedNumberRow>(
    "select id, value, meaning, source, confirmed_at from confirmed_numbers order by confirmed_at nulls last, id",
  );
  if (!rows.length) return CONFIRMED_NUMBERS;
  const allowed = rows.map((row) => `- ${row.value} — ${row.meaning}`).join("\n");
  const never = CONFIRMED_NUMBERS.split("## Never use")[1] ?? "";
  return `# Confirmed numbers allowlist\n\n## Allowed\n\n${allowed}\n\n## Never use${never}`;
}

async function latestCriticRuns(commitId: string): Promise<CriticDb[]> {
  return sql<CriticDb>(
    "select * from critic_runs where commit_id = $1 order by pass_number asc, created_at asc",
    [commitId],
  );
}

async function rawMasterContent(): Promise<string> {
  const rows = await sql<{ content: string }>(
    `select c.content
     from branches b
     join commits c on c.id = b.head_commit_id
     where b.name = 'main'
     limit 1`,
  );
  return rows[0]?.content ?? MASTER_RESUME;
}

async function postingForBranch(branch: BranchRow | null, master: string): Promise<string> {
  return branch?.jd_text?.trim() || master;
}

async function mapCommit(row: CommitDb, branch?: BranchRow | null): Promise<CommitRow> {
  const runs = await latestCriticRuns(row.id);
  let critic = criticFromRun(runs[runs.length - 1]);
  const resolvedBranch = branch ?? (await getBranch(row.branch_id));
  const master = resolvedBranch?.kind === "master" ? row.content : await rawMasterContent();
  const posting = await postingForBranch(resolvedBranch, master);
  if (!critic) {
    const numbers = await confirmedNumbersMarkdown();
    critic = runCritic(row.content, posting || "general resume", master, numbers);
    await insertCriticRun({
      commitId: row.id,
      passNumber: 1,
      critic,
    });
  }
  return {
    id: row.id,
    branch_id: row.branch_id,
    parent_commit_id: row.parent_commit_id,
    parent_id: row.parent_commit_id,
    message: row.message,
    author: asAuthor(row.author),
    content: row.content,
    critic_json: critic,
    fit_json: buildFitReport(row.content, posting || master, master),
    llm_passes: llmPassesFromRuns(runs),
    created_at: asIso(row.created_at),
  };
}

export async function insertCriticRun(opts: {
  commitId: string;
  passNumber: number;
  critic: CriticResult;
  writerNotes?: string[];
  llmCritic?: CriticResult | null;
}): Promise<void> {
  await sql(
    `insert into critic_runs (
      id, commit_id, pass_number, approved,
      factual_integrity, anti_slop_compliance, keyword_alignment, bullet_structure, ats_format, feedback
    ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`,
    [
      newId("cr"),
      opts.commitId,
      opts.passNumber,
      opts.critic.approved,
      opts.critic.scores.factual_integrity ?? 0,
      opts.critic.scores.anti_slop_compliance ?? 0,
      opts.critic.scores.keyword_alignment ?? 0,
      opts.critic.scores.bullet_structure ?? 0,
      opts.critic.scores.ats_format ?? 0,
      JSON.stringify({
        actionable_feedback: opts.critic.actionable_feedback,
        writer_notes: opts.writerNotes ?? [],
        llm_critic: opts.llmCritic ?? null,
        deterministic: opts.critic,
      }),
    ],
  );
}

export async function saveJobPosting(opts: {
  url?: string | null;
  company?: string | null;
  title?: string | null;
  rawText: string;
}): Promise<string> {
  const id = newId("jp");
  await sql(
    `insert into job_postings (id, url, company, title, raw_text, fetched_at)
     values ($1,$2,$3,$4,$5,now())`,
    [id, opts.url ?? null, opts.company ?? null, opts.title ?? null, opts.rawText],
  );
  return id;
}

async function seedConfirmedNumbers(): Promise<void> {
  const existing = await sql<{ id: string }>("select id from confirmed_numbers limit 1");
  if (existing.length) return;
  for (const row of parseConfirmedNumbers(CONFIRMED_NUMBERS)) {
    await sql(
      `insert into confirmed_numbers (id, value, meaning, source, confirmed_at)
       values ($1,$2,$3,$4,$5)`,
      [row.id, row.value, row.meaning, row.source, row.confirmed_at],
    );
  }
}

export async function ensureSeeded(): Promise<void> {
  await seedConfirmedNumbers();
  const existing = await sql<{ id: string }>("select id from branches limit 1");
  if (existing.length) return;

  await sql(
    `insert into job_postings (id, url, company, title, raw_text, fetched_at)
     values ($1,$2,$3,$4,$5,$6)`,
    [
      "jp_kimpton_4497586285",
      "https://www.linkedin.com/jobs/view/catering-sales-services-manager-at-kimpton-hotels-restaurants-4497586285",
      "Kimpton Armory Hotel Bozeman",
      "Catering Sales & Services Manager",
      KIMPTON_POSTING,
      "2026-12-29T17:45:00.000Z",
    ],
  );

  await sql(
    `insert into branches (id, name, parent_branch_id, kind, job_title, company, status)
     values ('br_main','main',null,'master',null,null,'active')`,
  );
  const numbers = await confirmedNumbersMarkdown();
  const masterCritic = runCritic(MASTER_RESUME, "master resume inventory", MASTER_RESUME, numbers);
  await sql(
    `insert into commits (id, branch_id, parent_commit_id, message, author, content, created_at)
     values ('c_main_seed','br_main',null,'seed: import master resume','app',$1,'2026-12-29T16:00:00.000Z')`,
    [MASTER_RESUME],
  );
  await insertCriticRun({ commitId: "c_main_seed", passNumber: 1, critic: masterCritic });
  await sql("update branches set head_commit_id = 'c_main_seed', updated_at = now() where id = 'br_main'");

  await sql(
    `insert into branches (
      id, name, parent_branch_id, parent_commit_id, kind, job_title, company, status, application_stage, apply_url, job_posting_id
    ) values (
      'br_kimpton_catering_20261229',
      'resume/kimpton_catering-sales-services-manager_20261229',
      'br_main',
      'c_main_seed',
      'job',
      'Catering Sales & Services Manager',
      'Kimpton Armory Hotel Bozeman',
      'active',
      'packet_ready',
      'https://www.linkedin.com/jobs/view/catering-sales-services-manager-at-kimpton-hotels-restaurants-4497586285',
      'jp_kimpton_4497586285'
    )`,
  );
  const v1Critic = runCritic(KIMPTON_RESUME_V1, KIMPTON_POSTING, MASTER_RESUME, numbers);
  const v2Critic = runCritic(KIMPTON_RESUME, KIMPTON_POSTING, MASTER_RESUME, numbers);
  await sql(
    `insert into commits (id, branch_id, parent_commit_id, message, author, content, created_at)
     values ('c_kimpton_v1','br_kimpton_catering_20261229',null,$1,'app',$2,'2026-12-29T16:00:00.000Z')`,
    ["morph: first Kimpton draft with NEEDS_DATA blanks", KIMPTON_RESUME_V1],
  );
  await insertCriticRun({ commitId: "c_kimpton_v1", passNumber: 1, critic: v1Critic });
  await sql(
    `insert into commits (id, branch_id, parent_commit_id, message, author, content, created_at)
     values ('c_kimpton_latest','br_kimpton_catering_20261229','c_kimpton_v1',$1,'app',$2,'2026-12-29T21:00:00.000Z')`,
    ["edit: fill confirmed Courtyard numbers and tighten skills", KIMPTON_RESUME],
  );
  await insertCriticRun({ commitId: "c_kimpton_latest", passNumber: 1, critic: v2Critic });
  await sql(
    "update branches set head_commit_id = 'c_kimpton_latest', updated_at = now() where id = 'br_kimpton_catering_20261229'",
  );
}

export async function listBranches(): Promise<BranchRow[]> {
  const rows = await sql<BranchDb>(`${BRANCH_SELECT} order by b.created_at asc, b.id asc`);
  return rows.map(mapBranch);
}

export async function getBranch(branchId: string): Promise<BranchRow | null> {
  const rows = await sql<BranchDb>(`${BRANCH_SELECT} where b.id = $1`, [branchId]);
  return rows[0] ? mapBranch(rows[0]) : null;
}

export async function getBranchByName(name: string): Promise<BranchRow | null> {
  const rows = await sql<BranchDb>(`${BRANCH_SELECT} where b.name = $1`, [name]);
  return rows[0] ? mapBranch(rows[0]) : null;
}

export async function listCommits(branchId: string): Promise<CommitRow[]> {
  const branch = await getBranch(branchId);
  const rows = await sql<CommitDb>(
    "select * from commits where branch_id = $1 order by created_at asc, id asc",
    [branchId],
  );
  const mapped: CommitRow[] = [];
  for (const row of rows) mapped.push(await mapCommit(row, branch));
  return mapped;
}

async function commitById(commitId: string): Promise<CommitDb | null> {
  const rows = await sql<CommitDb>("select * from commits where id = $1", [commitId]);
  return rows[0] ?? null;
}

export async function advanceHead(branchId: string): Promise<string | null> {
  const branchRows = await sql<{ head_commit_id: string | null }>(
    "select head_commit_id from branches where id = $1",
    [branchId],
  );
  if (!branchRows[0]) return null;
  let headId = branchRows[0].head_commit_id;
  const commits = await sql<CommitDb>(
    "select * from commits where branch_id = $1 order by created_at asc, id asc",
    [branchId],
  );
  if (!commits.length) return null;
  if (!headId || !commits.some((c) => c.id === headId)) {
    headId = commits[commits.length - 1].id;
  }
  let moved = true;
  while (moved) {
    moved = false;
    const children = commits.filter((c) => c.parent_commit_id === headId);
    if (!children.length) break;
    children.sort((a, b) => asIso(a.created_at).localeCompare(asIso(b.created_at)) || a.id.localeCompare(b.id));
    headId = children[children.length - 1].id;
    moved = true;
  }
  if (headId !== branchRows[0].head_commit_id) {
    await sql("update branches set head_commit_id = $2, updated_at = now() where id = $1", [branchId, headId]);
  }
  return headId;
}

export async function headCommit(branchId: string): Promise<CommitRow | null> {
  const headId = await advanceHead(branchId);
  if (!headId) return null;
  return getCommit(headId);
}

export async function getCommit(commitId: string): Promise<CommitRow | null> {
  const row = await commitById(commitId);
  if (!row) return null;
  return mapCommit(row);
}

export async function commitContent(commitId: string | null | undefined): Promise<string | null> {
  if (!commitId) return null;
  const row = await commitById(commitId);
  return row?.content ?? null;
}

export async function commitMeta(commitId: string): Promise<{ id: string; branch_id: string; parent_commit_id: string | null; author: CommitAuthor; content: string } | null> {
  const row = await commitById(commitId);
  if (!row) return null;
  return {
    id: row.id,
    branch_id: row.branch_id,
    parent_commit_id: row.parent_commit_id,
    author: asAuthor(row.author),
    content: row.content,
  };
}

export async function masterContent(): Promise<string> {
  const master = await getBranchByName("main");
  if (!master) return MASTER_RESUME;
  await advanceHead(master.id);
  return rawMasterContent();
}

export async function insertCommit(opts: {
  branchId: string;
  parentId: string | null;
  message: string;
  content: string;
  author?: CommitAuthor;
  critic: CriticResult;
  fit?: FitReport;
  llmPasses?: LlmPassRecord[] | null;
}): Promise<CommitRow> {
  const id = newId("c");
  await sql(
    `insert into commits (id, branch_id, parent_commit_id, message, author, content)
     values ($1,$2,$3,$4,$5,$6)`,
    [id, opts.branchId, opts.parentId, opts.message, opts.author ?? "user", opts.content],
  );
  if (opts.llmPasses?.length) {
    for (const pass of opts.llmPasses) {
      await insertCriticRun({
        commitId: id,
        passNumber: pass.pass,
        critic: pass.deterministic,
        writerNotes: pass.writerNotes,
        llmCritic: pass.llmCritic,
      });
    }
  } else {
    await insertCriticRun({ commitId: id, passNumber: 1, critic: opts.critic });
  }
  await sql("update branches set head_commit_id = $2, updated_at = now() where id = $1", [opts.branchId, id]);
  const row = await getCommit(id);
  if (!row) throw new Error("commit insert failed");
  return row;
}

export async function createBranch(opts: {
  name: string;
  kind: BranchKind;
  parentId: string | null;
  parentCommitId: string | null;
  company?: string | null;
  jobTitle?: string | null;
  jdText?: string | null;
  jdUrl?: string | null;
  content: string;
  message: string;
  author?: CommitAuthor;
  critic: CriticResult;
  fit: FitReport;
  llmPasses?: LlmPassRecord[] | null;
  syncedRoleCommitId?: string | null;
}): Promise<{ branch: BranchRow; commit: CommitRow }> {
  const id = newId("br");
  let postingId: string | null = null;
  if (opts.jdText?.trim()) {
    postingId = await saveJobPosting({
      url: opts.jdUrl,
      company: opts.company,
      title: opts.jobTitle,
      rawText: opts.jdText,
    });
  }
  await sql(
    `insert into branches (
      id, name, parent_branch_id, parent_commit_id, kind, job_title, company, status, application_stage, apply_url, job_posting_id, synced_role_commit_id
    ) values ($1,$2,$3,$4,$5,$6,$7,'active','saved',$8,$9,$10)`,
    [
      id,
      opts.name,
      opts.parentId,
      opts.parentCommitId,
      opts.kind,
      opts.jobTitle ?? null,
      opts.company ?? null,
      opts.jdUrl ?? null,
      postingId,
      opts.syncedRoleCommitId ?? null,
    ],
  );
  const commit = await insertCommit({
    branchId: id,
    parentId: opts.parentCommitId,
    message: opts.message,
    content: opts.content,
    author: opts.author ?? "app",
    critic: opts.critic,
    fit: opts.fit,
    llmPasses: opts.llmPasses,
  });
  const branch = await getBranch(id);
  if (!branch) throw new Error("branch insert failed");
  return { branch, commit };
}

export async function savePending(opts: {
  branchId: string;
  baseCommitId: string;
  proposed: string;
  changes: ChangeHunk[];
  critic: CriticResult;
  fit: FitReport;
  llmPasses: LlmPassRecord[];
}): Promise<PendingRow> {
  await sql("delete from pending_reviews where branch_id = $1", [opts.branchId]);
  const id = newId("rv");
  await sql(
    `insert into pending_reviews (id, branch_id, base_commit_id, proposed_content, changes_json, critic_json, fit_json, llm_passes)
     values ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,$8::jsonb)`,
    [
      id,
      opts.branchId,
      opts.baseCommitId,
      opts.proposed,
      JSON.stringify(opts.changes),
      JSON.stringify(opts.critic),
      JSON.stringify(opts.fit),
      JSON.stringify(opts.llmPasses),
    ],
  );
  const row = await getPending(opts.branchId);
  if (!row) throw new Error("pending insert failed");
  return row;
}

export async function getPending(branchId: string): Promise<PendingRow | null> {
  const rows = await sql<PendingRow>(
    "select * from pending_reviews where branch_id = $1 order by created_at desc limit 1",
    [branchId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    ...r,
    created_at: asIso(r.created_at),
    changes_json: asJson<ChangeHunk[]>(r.changes_json) ?? [],
    critic_json: asJson<CriticResult>(r.critic_json),
    fit_json: asJson<FitReport>(r.fit_json),
    llm_passes: asJson<LlmPassRecord[]>(r.llm_passes),
  };
}

export async function updatePendingChanges(branchId: string, changes: ChangeHunk[], proposed: string): Promise<void> {
  await sql("update pending_reviews set changes_json = $2::jsonb, proposed_content = $3 where branch_id = $1", [
    branchId,
    JSON.stringify(changes),
    proposed,
  ]);
}

export async function clearPending(branchId: string): Promise<void> {
  await sql("delete from pending_reviews where branch_id = $1", [branchId]);
}

export async function updateBranchTracking(opts: {
  branchId: string;
  applicationStage: ApplicationStage;
  appliedAt?: string | null;
  closeDate?: string | null;
  applyUrl?: string | null;
  nextStep?: string | null;
}): Promise<BranchRow> {
  if (!isApplicationStage(opts.applicationStage)) {
    throw new Error("application_stage must be saved, packet_ready, applied, interview, offer, or closed");
  }
  const appliedAt = requireDate(opts.appliedAt, "applied_at");
  const closeDate = requireDate(opts.closeDate, "close_date");
  const applyUrl = emptyToNull(opts.applyUrl);
  if (applyUrl && !/^https?:\/\//i.test(applyUrl)) throw new Error("apply_url must start with http:// or https://");
  await sql(
    `update branches
     set application_stage = $2,
         applied_at = $3,
         close_date = $4,
         apply_url = $5,
         next_step = $6,
         updated_at = now()
     where id = $1`,
    [opts.branchId, opts.applicationStage, appliedAt, closeDate, applyUrl, emptyToNull(opts.nextStep)],
  );
  const branch = await getBranch(opts.branchId);
  if (!branch) throw new Error("Branch not found");
  return branch;
}

export async function deleteBranch(branchId: string): Promise<void> {
  const branch = await getBranch(branchId);
  if (!branch) return;
  if (branch.kind === "master" || branch.name === "main") throw new Error("The master branch cannot be deleted.");
  const children = await sql<{ id: string }>("select id from branches where parent_branch_id = $1", [branchId]);
  if (children.length) throw new Error("Move or delete child branches before deleting this branch.");
  await sql("update branches set head_commit_id = null where id = $1", [branchId]);
  await sql("delete from pending_reviews where branch_id = $1", [branchId]);
  await sql("delete from role_proposals where role_branch_id = $1 or source_branch_id = $1", [branchId]);
  await sql("delete from commits where branch_id = $1", [branchId]);
  await sql("delete from branches where id = $1", [branchId]);
}

export async function setSyncedRoleCommit(branchId: string, commitId: string | null): Promise<void> {
  await sql("update branches set synced_role_commit_id = $2, updated_at = now() where id = $1", [branchId, commitId]);
}

export async function reparentJobBranch(opts: {
  branchId: string;
  parentBranchId: string;
}): Promise<BranchRow> {
  const job = await getBranch(opts.branchId);
  if (!job) throw new Error("Branch not found");
  if (job.kind !== "job") throw new Error("Only a job branch can be reparented.");
  const parent = await getBranch(opts.parentBranchId);
  if (!parent) throw new Error("Parent branch not found");
  if (parent.kind !== "master" && parent.kind !== "general") {
    throw new Error("A job branch can parent to master or a role branch.");
  }
  const parentHead = await headCommit(parent.id);
  if (!parentHead) throw new Error("Parent has no commits");
  const synced = parent.kind === "general" ? parentHead.id : null;
  await sql(
    `update branches
     set parent_branch_id = $2,
         parent_commit_id = $3,
         synced_role_commit_id = $4,
         updated_at = now()
     where id = $1`,
    [job.id, parent.id, parentHead.id, synced],
  );
  const updated = await getBranch(job.id);
  if (!updated) throw new Error("Reparent failed");
  return updated;
}
