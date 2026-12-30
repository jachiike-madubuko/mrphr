import { runCritic } from "./critic";
import { storageMode } from "./db";
import { buildFitReport } from "./fit";
import { llmAvailable } from "./llm";
import { loadRoleContext, type RoleContext } from "./roles";
import {
  confirmedNumbersMarkdown,
  ensureSeeded,
  getPending,
  headCommit,
  listBranches,
  listCommits,
  masterContent,
  type BranchRow,
  type CommitRow,
  type PendingRow,
} from "./store";

export type BranchView = BranchRow & {
  head: CommitRow | null;
  commitCount: number;
};

export type WorkspaceState = {
  llmAvailable: boolean;
  storageMode: "neon" | "postgres" | "fallback";
  master: string;
  branches: BranchView[];
  pending: PendingRow | null;
  role: RoleContext;
};

export async function loadWorkspace(activeBranchId?: string | null): Promise<WorkspaceState> {
  await ensureSeeded();
  const branches = await listBranches();
  const views: BranchView[] = [];
  for (const branch of branches) {
    const head = await headCommit(branch.id);
    const commits = await listCommits(branch.id);
    views.push({ ...branch, head, commitCount: commits.length, head_commit_id: head?.id ?? branch.head_commit_id });
  }
  const active = activeBranchId ?? views.find((b) => b.kind !== "master")?.id ?? views[0]?.id ?? null;
  const pending = active ? await getPending(active) : null;
  const activeView = views.find((b) => b.id === active) ?? null;
  return {
    llmAvailable: llmAvailable(),
    storageMode: storageMode(),
    master: await masterContent(),
    branches: views,
    pending,
    role: await loadRoleContext(activeView, views),
  };
}

export async function analyzeContent(content: string, posting: string, master: string) {
  const numbers = await confirmedNumbersMarkdown();
  const critic = runCritic(content, posting || "general resume", master, numbers);
  const fit = buildFitReport(content, posting || master, master);
  return { critic, fit };
}

export async function requireHead(branchId: string): Promise<CommitRow> {
  const head = await headCommit(branchId);
  if (!head) throw new Error("Branch has no commits");
  return head;
}
