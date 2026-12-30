import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import { branchNameForRole } from "@/lib/morph-local";
import { createBranch, deleteBranch, ensureSeeded, getBranch, getBranchByName, headCommit, masterContent } from "@/lib/store";
import { analyzeContent } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  await ensureSeeded();
  const body = (await request.json().catch(() => null)) as {
    parentBranchId?: string;
    name?: string;
    role?: string;
    kind?: "job" | "role" | "general";
    jdText?: string;
  } | null;
  if (!body?.parentBranchId) return json({ error: "parentBranchId required" }, 400);
  const requested = await getBranch(body.parentBranchId);
  if (!requested) return json({ error: "Parent branch not found" }, 404);
  const kind = body.kind === "job" ? "job" : "general";
  const parent =
    kind === "general"
      ? ((await getBranchByName("main")) ?? requested)
      : requested;
  const head = await headCommit(parent.id);
  if (!head) return json({ error: "Parent has no commits" }, 400);
  const role = (body.role ?? "role").trim();
  const name = (body.name ?? branchNameForRole(role)).trim();
  const master = await masterContent();
  const posting = body.jdText ?? parent.jd_text ?? master;
  const analysis = await analyzeContent(head.content, posting, master);
  try {
    const created = await createBranch({
      name,
      kind,
      parentId: parent.id,
      parentCommitId: head.id,
      company: body.kind === "job" ? parent.company : null,
      jobTitle: role,
      jdText: body.jdText ?? parent.jd_text,
      jdUrl: parent.jd_url,
      content: head.content,
      message: `fork: ${name} from ${parent.name}`,
      critic: analysis.critic,
      fit: analysis.fit,
      syncedRoleCommitId: kind === "job" && parent.kind === "general" ? head.id : null,
    });
    return json(created);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Could not create branch" }, 400);
  }
}

export async function DELETE(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const url = new URL(request.url);
  const branchId = url.searchParams.get("branchId") ?? "";
  try {
    await deleteBranch(branchId);
    return json({ ok: true });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Delete failed" }, 400);
  }
}
