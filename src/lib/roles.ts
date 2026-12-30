import { runCritic, type CriticResult } from "./critic";
import { applyReview, hunksFromDiff, diffLines, type ChangeHunk } from "./diff";
import { buildFitReport } from "./fit";
import { isRoleKind } from "./kind";
import { newId } from "./ids";
import {
  applyHunksToRole,
  applyPullHunks,
  isPullOpen,
  isSentLocked,
  overlappingRoleHunks,
  threeWayPull,
  type PullHunk,
} from "./role-diff";
import { sql } from "./db";
import {
  commitContent,
  commitMeta,
  confirmedNumbersMarkdown,
  getBranch,
  headCommit,
  insertCommit,
  listBranches,
  masterContent,
  setSyncedRoleCommit,
  type BranchRow,
  type CommitRow,
} from "./store";
import type { ApplicationStage } from "./stages";

async function analyzeContent(content: string, posting: string, master: string) {
  const numbers = await confirmedNumbersMarkdown();
  const critic = runCritic(content, posting || "general resume", master, numbers);
  const fit = buildFitReport(content, posting || master, master);
  return { critic, fit };
}

export type ProposalStatus = "pending" | "accepted" | "rejected";

export type RoleProposal = {
  id: string;
  role_branch_id: string;
  source_branch_id: string;
  source_branch_name: string;
  source_commit_id: string | null;
  reason: string;
  proposed_content: string;
  changes_json: ChangeHunk[];
  status: ProposalStatus;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type RoleChild = {
  id: string;
  name: string;
  company: string | null;
  job_title: string | null;
  application_stage: ApplicationStage;
  outcome: string;
  critic: CriticResult | null;
  locked: boolean;
};

export type RoleAggregates = {
  jobs: number;
  applications: number;
  interviews: number;
  avg_factual_integrity: number | null;
  avg_anti_slop_compliance: number | null;
  avg_keyword_alignment: number | null;
  avg_bullet_structure: number | null;
  avg_ats_format: number | null;
};

export type RolePullState = {
  status: "none" | "pull" | "locked";
  roleBranchId: string;
  roleName: string;
  roleOldCommitId: string | null;
  roleNewCommitId: string;
  hunks: PullHunk[];
};

export type RoleContext = {
  roleBranchId: string | null;
  roleName: string | null;
  roleContent: string | null;
  roleHeadCommitId: string | null;
  proposals: RoleProposal[];
  pull: RolePullState | null;
  children: RoleChild[];
  aggregates: RoleAggregates | null;
};

type ProposalDb = {
  id: string;
  role_branch_id: string;
  source_branch_id: string;
  source_commit_id: string | null;
  reason: string;
  proposed_content: string;
  changes_json: unknown;
  status: string;
  review_note: string | null;
  created_at: unknown;
  reviewed_at: unknown;
  source_branch_name?: string;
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

function asStatus(value: string): ProposalStatus {
  if (value === "accepted" || value === "rejected" || value === "pending") return value;
  return "pending";
}

function mapProposal(row: ProposalDb): RoleProposal {
  return {
    id: row.id,
    role_branch_id: row.role_branch_id,
    source_branch_id: row.source_branch_id,
    source_branch_name: row.source_branch_name ?? row.source_branch_id,
    source_commit_id: row.source_commit_id,
    reason: row.reason,
    proposed_content: row.proposed_content,
    changes_json: asJson<ChangeHunk[]>(row.changes_json) ?? [],
    status: asStatus(row.status),
    review_note: row.review_note,
    created_at: asIso(row.created_at),
    reviewed_at: row.reviewed_at ? asIso(row.reviewed_at) : null,
  };
}

export async function roleParentOf(branch: BranchRow): Promise<BranchRow | null> {
  if (!branch.parent_branch_id) return null;
  const parent = await getBranch(branch.parent_branch_id);
  if (parent && isRoleKind(parent.kind)) return parent;
  return null;
}

export async function resolveMorphParent(parentBranchId?: string | null): Promise<{
  parent: BranchRow | null;
  parentHead: CommitRow | null;
  base: string;
  syncedRoleCommitId: string | null;
}> {
  const master = await masterContent();
  if (!parentBranchId) {
    const main = (await listBranches()).find((b) => b.kind === "master") ?? null;
    const head = main ? await headCommit(main.id) : null;
    return { parent: main, parentHead: head, base: head?.content ?? master, syncedRoleCommitId: null };
  }
  const requested = await getBranch(parentBranchId);
  if (!requested) throw new Error("Parent branch not found");

  if (isRoleKind(requested.kind)) {
    const head = await headCommit(requested.id);
    return {
      parent: requested,
      parentHead: head,
      base: head?.content ?? master,
      syncedRoleCommitId: head?.id ?? null,
    };
  }

  if (requested.kind === "job") {
    const role = await roleParentOf(requested);
    if (role) {
      const head = await headCommit(role.id);
      return {
        parent: role,
        parentHead: head,
        base: head?.content ?? master,
        syncedRoleCommitId: head?.id ?? null,
      };
    }
  }

  const head = await headCommit(requested.id);
  return {
    parent: requested,
    parentHead: head,
    base: head?.content ?? master,
    syncedRoleCommitId: null,
  };
}

export async function listProposals(roleBranchId: string, status: ProposalStatus | "all" = "pending"): Promise<RoleProposal[]> {
  const rows =
    status === "all"
      ? await sql<ProposalDb>(
          `select p.*, b.name as source_branch_name
           from role_proposals p
           join branches b on b.id = p.source_branch_id
           where p.role_branch_id = $1
           order by p.created_at desc, p.id desc`,
          [roleBranchId],
        )
      : await sql<ProposalDb>(
          `select p.*, b.name as source_branch_name
           from role_proposals p
           join branches b on b.id = p.source_branch_id
           where p.role_branch_id = $1 and p.status = $2
           order by p.created_at desc, p.id desc`,
          [roleBranchId, status],
        );
  return rows.map(mapProposal);
}

export async function getProposal(proposalId: string): Promise<RoleProposal | null> {
  const rows = await sql<ProposalDb>(
    `select p.*, b.name as source_branch_name
     from role_proposals p
     join branches b on b.id = p.source_branch_id
     where p.id = $1`,
    [proposalId],
  );
  return rows[0] ? mapProposal(rows[0]) : null;
}

async function pendingForCommit(sourceBranchId: string, sourceCommitId: string): Promise<RoleProposal | null> {
  const rows = await sql<ProposalDb>(
    `select p.*, b.name as source_branch_name
     from role_proposals p
     join branches b on b.id = p.source_branch_id
     where p.source_branch_id = $1 and p.source_commit_id = $2 and p.status = 'pending'
     limit 1`,
    [sourceBranchId, sourceCommitId],
  );
  return rows[0] ? mapProposal(rows[0]) : null;
}

export async function createProposal(opts: {
  sourceBranchId: string;
  reason: string;
  hunks?: ChangeHunk[];
  sourceCommitId?: string | null;
}): Promise<RoleProposal> {
  const source = await getBranch(opts.sourceBranchId);
  if (!source) throw new Error("Source branch not found");
  if (source.kind !== "job") throw new Error("Propose to role from a job branch.");
  const role = await roleParentOf(source);
  if (!role) throw new Error("This job is still parented to master. Reparent it under a role first.");
  const roleHead = await headCommit(role.id);
  const jobHead = await headCommit(source.id);
  if (!roleHead || !jobHead) throw new Error("Role or job branch has no commits");

  let hunks = opts.hunks?.filter((h) => h.accepted !== false) ?? [];
  let sourceCommitId = opts.sourceCommitId ?? jobHead.id;

  if (opts.sourceCommitId) {
    const commit = await commitMeta(opts.sourceCommitId);
    if (!commit || commit.branch_id !== source.id) throw new Error("Commit is not on this job branch");
    sourceCommitId = commit.id;
    if (!hunks.length) {
      const before = (await commitContent(commit.parent_commit_id)) ?? roleHead.content;
      hunks = hunksFromDiff(diffLines(before, commit.content)).map((h) => ({ ...h, accepted: true }));
    }
  } else if (!hunks.length) {
    hunks = hunksFromDiff(diffLines(roleHead.content, jobHead.content)).map((h) => ({ ...h, accepted: true }));
  }

  if (!hunks.length) throw new Error("No selected changes to propose.");
  const reason = opts.reason.trim();
  if (reason.length < 3) throw new Error("Add a short reason for the role proposal.");

  const proposed = applyHunksToRole(roleHead.content, hunks);
  const id = newId("rp");
  await sql(
    `insert into role_proposals (
      id, role_branch_id, source_branch_id, source_commit_id, reason, proposed_content, changes_json, status
    ) values ($1,$2,$3,$4,$5,$6,$7::jsonb,'pending')`,
    [id, role.id, source.id, sourceCommitId, reason, proposed, JSON.stringify(hunks)],
  );
  const row = await getProposal(id);
  if (!row) throw new Error("Proposal insert failed");
  return row;
}

export async function maybeAutoPropose(opts: {
  branchId: string;
  previousContent: string;
  commit: CommitRow;
}): Promise<RoleProposal | null> {
  if (opts.commit.author !== "user") return null;
  const branch = await getBranch(opts.branchId);
  if (!branch || branch.kind !== "job") return null;
  const role = await roleParentOf(branch);
  if (!role) return null;
  const existing = await pendingForCommit(branch.id, opts.commit.id);
  if (existing) return existing;
  const roleHead = await headCommit(role.id);
  if (!roleHead) return null;
  const hunks = overlappingRoleHunks(opts.previousContent, opts.commit.content, roleHead.content);
  if (!hunks.length) return null;
  return createProposal({
    sourceBranchId: branch.id,
    sourceCommitId: opts.commit.id,
    reason: "Auto-suggested: this user edit changes a line that also exists on the role branch.",
    hunks,
  });
}

export async function reviewProposal(opts: {
  proposalId: string;
  accept: boolean;
  changes?: ChangeHunk[];
  note?: string | null;
}): Promise<{ proposal: RoleProposal; commit: CommitRow | null }> {
  const proposal = await getProposal(opts.proposalId);
  if (!proposal) throw new Error("Proposal not found");
  if (proposal.status !== "pending") throw new Error("Proposal is already reviewed");
  const role = await getBranch(proposal.role_branch_id);
  if (!role || !isRoleKind(role.kind)) throw new Error("Role branch not found");

  if (!opts.accept) {
    await sql(
      `update role_proposals
       set status = 'rejected', review_note = $2, reviewed_at = now()
       where id = $1`,
      [proposal.id, opts.note?.trim() || null],
    );
    const updated = await getProposal(proposal.id);
    if (!updated) throw new Error("Proposal update failed");
    return { proposal: updated, commit: null };
  }

  const head = await headCommit(role.id);
  if (!head) throw new Error("Role branch has no commits");
  const changes = opts.changes ?? proposal.changes_json;
  const assembled = applyReview(head.content, proposal.proposed_content, changes);
  const master = await masterContent();
  const posting = role.jd_text ?? master;
  const analysis = await analyzeContent(assembled, posting, master);
  const commit = await insertCommit({
    branchId: role.id,
    parentId: head.id,
    message: `proposal: accept from ${proposal.source_branch_name}`,
    content: assembled,
    author: "user",
    critic: analysis.critic,
    fit: analysis.fit,
  });
  await sql(
    `update role_proposals
     set status = 'accepted', review_note = $2, reviewed_at = now(), proposed_content = $3, changes_json = $4::jsonb
     where id = $1`,
    [proposal.id, opts.note?.trim() || null, assembled, JSON.stringify(changes)],
  );
  const updated = await getProposal(proposal.id);
  if (!updated) throw new Error("Proposal update failed");
  return { proposal: updated, commit };
}

export async function loadPullState(job: BranchRow): Promise<RolePullState | null> {
  if (job.kind !== "job") return null;
  const role = await roleParentOf(job);
  if (!role) return null;
  const roleHead = await headCommit(role.id);
  const jobHead = await headCommit(job.id);
  if (!roleHead || !jobHead) return null;
  const syncedId = job.synced_role_commit_id ?? job.parent_commit_id;
  if (!syncedId || syncedId === roleHead.id) {
    return {
      status: "none",
      roleBranchId: role.id,
      roleName: role.name,
      roleOldCommitId: syncedId,
      roleNewCommitId: roleHead.id,
      hunks: [],
    };
  }
  if (isSentLocked(job.application_stage)) {
    return {
      status: "locked",
      roleBranchId: role.id,
      roleName: role.name,
      roleOldCommitId: syncedId,
      roleNewCommitId: roleHead.id,
      hunks: [],
    };
  }
  if (!isPullOpen(job.application_stage)) {
    return {
      status: "locked",
      roleBranchId: role.id,
      roleName: role.name,
      roleOldCommitId: syncedId,
      roleNewCommitId: roleHead.id,
      hunks: [],
    };
  }
  const roleOld = (await commitContent(syncedId)) ?? roleHead.content;
  return {
    status: "pull",
    roleBranchId: role.id,
    roleName: role.name,
    roleOldCommitId: syncedId,
    roleNewCommitId: roleHead.id,
    hunks: threeWayPull(roleOld, roleHead.content, jobHead.content),
  };
}

export async function applyRolePull(opts: {
  branchId: string;
  hunks: PullHunk[];
}): Promise<CommitRow | null> {
  const job = await getBranch(opts.branchId);
  if (!job) throw new Error("Branch not found");
  if (job.kind !== "job") throw new Error("Pull role changes onto a job branch.");
  if (!isPullOpen(job.application_stage)) {
    throw new Error("This job is locked at the sent version. Role updates are not applied.");
  }
  const pull = await loadPullState(job);
  if (!pull || pull.status !== "pull") throw new Error("No role update to pull.");
  const jobHead = await headCommit(job.id);
  if (!jobHead) throw new Error("Job branch has no commits");
  const assembled = applyPullHunks(jobHead.content, opts.hunks);
  await setSyncedRoleCommit(job.id, pull.roleNewCommitId);
  if (assembled === jobHead.content) return null;
  const master = await masterContent();
  const posting = job.jd_text ?? master;
  const analysis = await analyzeContent(assembled, posting, master);
  return insertCommit({
    branchId: job.id,
    parentId: jobHead.id,
    message: `pull: role ${pull.roleName} ${pull.roleNewCommitId}`,
    content: assembled,
    author: "user",
    critic: analysis.critic,
    fit: analysis.fit,
  });
}

function avg(values: number[]): number | null {
  if (!values.length) return null;
  return Math.round(values.reduce((sum, n) => sum + n, 0) / values.length);
}

function outcomeFor(stage: ApplicationStage): string {
  if (stage === "applied" || stage === "interview" || stage === "offer" || stage === "closed") return stage;
  return "in progress";
}

export async function roleDashboard(role: BranchRow, branches: Array<BranchRow & { head: CommitRow | null }>): Promise<{
  children: RoleChild[];
  aggregates: RoleAggregates;
}> {
  const children = branches
    .filter((b) => b.kind === "job" && b.parent_branch_id === role.id)
    .map((b) => ({
      id: b.id,
      name: b.name,
      company: b.company,
      job_title: b.job_title,
      application_stage: b.application_stage,
      outcome: outcomeFor(b.application_stage),
      critic: b.head?.critic_json ?? null,
      locked: isSentLocked(b.application_stage),
    }));
  const scores = children.map((c) => c.critic?.scores).filter((s): s is CriticResult["scores"] => Boolean(s));
  return {
    children,
    aggregates: {
      jobs: children.length,
      applications: children.filter((c) => c.outcome !== "in progress").length,
      interviews: children.filter((c) => c.application_stage === "interview" || c.application_stage === "offer").length,
      avg_factual_integrity: avg(scores.map((s) => s.factual_integrity ?? 0)),
      avg_anti_slop_compliance: avg(scores.map((s) => s.anti_slop_compliance ?? 0)),
      avg_keyword_alignment: avg(scores.map((s) => s.keyword_alignment ?? 0)),
      avg_bullet_structure: avg(scores.map((s) => s.bullet_structure ?? 0)),
      avg_ats_format: avg(scores.map((s) => s.ats_format ?? 0)),
    },
  };
}

export async function loadRoleContext(
  active: (BranchRow & { head: CommitRow | null }) | null,
  branches: Array<BranchRow & { head: CommitRow | null }>,
): Promise<RoleContext> {
  const empty: RoleContext = {
    roleBranchId: null,
    roleName: null,
    roleContent: null,
    roleHeadCommitId: null,
    proposals: [],
    pull: null,
    children: [],
    aggregates: null,
  };
  if (!active) return empty;

  if (isRoleKind(active.kind)) {
    const dash = await roleDashboard(active, branches);
    return {
      roleBranchId: active.id,
      roleName: active.name,
      roleContent: active.head?.content ?? null,
      roleHeadCommitId: active.head?.id ?? null,
      proposals: await listProposals(active.id, "pending"),
      pull: null,
      children: dash.children,
      aggregates: dash.aggregates,
    };
  }

  if (active.kind === "job") {
    const role = branches.find((b) => b.id === active.parent_branch_id && isRoleKind(b.kind)) ?? null;
    return {
      roleBranchId: role?.id ?? null,
      roleName: role?.name ?? null,
      roleContent: role?.head?.content ?? null,
      roleHeadCommitId: role?.head?.id ?? null,
      proposals: [],
      pull: await loadPullState(active),
      children: [],
      aggregates: null,
    };
  }

  return empty;
}
