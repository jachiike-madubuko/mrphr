import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import { morphResume } from "@/lib/morph";
import { branchNameForJob, branchNameForRole, guessCompanyRole } from "@/lib/morph-local";
import { resolveMorphParent } from "@/lib/roles";
import {
  confirmedNumbersMarkdown,
  createBranch,
  ensureSeeded,
  getBranch,
  getBranchByName,
  headCommit,
  masterContent,
  savePending,
} from "@/lib/store";
import { analyzeContent } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  await ensureSeeded();

  const body = (await request.json().catch(() => null)) as {
    jdText?: string;
    jdUrl?: string;
    parentBranchId?: string;
    kind?: "job" | "role" | "general";
    company?: string;
    role?: string;
    name?: string;
    existingBranchId?: string;
  } | null;
  if (!body) return json({ error: "Invalid JSON" }, 400);

  const posting = (body.jdText ?? "").trim();
  if (posting.length < 40) return json({ error: "Paste a job description, or fetch one from a URL first." }, 400);
  if (posting.length > 40_000) return json({ error: "Job description is too long." }, 400);

  const master = await masterContent();
  let resolved;
  try {
    resolved = await resolveMorphParent(body.parentBranchId);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Parent branch not found" }, 404);
  }
  const parent = resolved.parent;
  const parentHead = resolved.parentHead;
  const base = resolved.base;

  const guessed = guessCompanyRole(posting);
  const company = (body.company ?? guessed.company).trim() || "employer";
  const role = (body.role ?? guessed.role).trim() || "role";
  const kind = body.kind === "role" || body.kind === "general" ? "general" : "job";
  let name = (body.name ?? (kind === "general" ? branchNameForRole(role) : branchNameForJob(company, role))).trim();
  if (!body.existingBranchId && (await getBranchByName(name))) {
    name = `${name}_${Date.now().toString().slice(-4)}`;
  }
  if (!/^resume\/[a-z0-9._-]+$/.test(name) && name !== "main") {
    return json({ error: "Branch names must look like resume/company_role_YYYYMMDD or resume/role_name." }, 400);
  }

  const morphed = await morphResume({ master, base, posting, confirmedNumbers: await confirmedNumbersMarkdown() });

  let branchId = body.existingBranchId ?? "";
  if (branchId) {
    const existing = await getBranch(branchId);
    if (!existing) return json({ error: "Branch not found" }, 404);
    if (existing.kind === "master") return json({ error: "Morph a branch, not the master." }, 400);
  } else {
    const analysis = await analyzeContent(base, posting, master);
    const created = await createBranch({
      name,
      kind,
      parentId: parent?.id ?? null,
      parentCommitId: parentHead?.id ?? null,
      company: kind === "general" ? null : company,
      jobTitle: role,
      jdText: kind === "general" ? null : posting,
      jdUrl: kind === "general" ? null : (body.jdUrl ?? null),
      content: base,
      message: `fork: ${name} from ${parent?.name ?? "main"}`,
      critic: analysis.critic,
      fit: analysis.fit,
      syncedRoleCommitId: kind === "job" ? resolved.syncedRoleCommitId : null,
    });
    branchId = created.branch.id;
  }

  const head = await headCommit(branchId);
  if (!head) return json({ error: "Branch has no commits" }, 500);
  const pending = await savePending({
    branchId,
    baseCommitId: head.id,
    proposed: morphed.markdown,
    changes: morphed.changes,
    critic: morphed.critic,
    fit: morphed.fit,
    llmPasses: morphed.llmPasses,
  });

  return json({
    branchId,
    pending,
    usedLlm: morphed.usedLlm,
    warning: morphed.warning,
    parentBranchId: parent?.id ?? null,
    baseCommitId: parentHead?.id ?? null,
  });
}
