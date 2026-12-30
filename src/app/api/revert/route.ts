import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import { maybeAutoPropose } from "@/lib/roles";
import { getBranch, getCommit, headCommit, insertCommit, masterContent } from "@/lib/store";
import { analyzeContent } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as { branchId?: string; commitId?: string } | null;
  if (!body?.branchId || !body.commitId) return json({ error: "branchId and commitId required" }, 400);
  const branch = await getBranch(body.branchId);
  if (!branch) return json({ error: "Branch not found" }, 404);
  const target = await getCommit(body.commitId);
  if (!target || target.branch_id !== branch.id) return json({ error: "Commit not on this branch" }, 400);
  const head = await headCommit(branch.id);
  const master = await masterContent();
  const posting = branch.jd_text ?? master;
  const analysis = await analyzeContent(target.content, posting, master);
  const previous = head?.content ?? target.content;
  const commit = await insertCommit({
    branchId: branch.id,
    parentId: head?.id ?? null,
    message: `revert: restore ${target.id} (${target.message})`,
    content: target.content,
    author: "user",
    critic: analysis.critic,
    fit: analysis.fit,
  });
  const proposal = await maybeAutoPropose({ branchId: branch.id, previousContent: previous, commit });
  return json({ commit, proposal });
}
