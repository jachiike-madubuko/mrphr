import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import { applyReview, type ChangeHunk } from "@/lib/diff";
import { maybeAutoPropose } from "@/lib/roles";
import { sanitizeDraft } from "@/lib/sanitize";
import {
  clearPending,
  getBranch,
  getPending,
  headCommit,
  insertCommit,
  confirmedNumbersMarkdown,
  masterContent,
  updatePendingChanges,
} from "@/lib/store";
import { analyzeContent } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as {
    branchId?: string;
    changes?: ChangeHunk[];
    commit?: boolean;
    message?: string;
  } | null;
  if (!body?.branchId) return json({ error: "branchId required" }, 400);
  const branch = await getBranch(body.branchId);
  if (!branch) return json({ error: "Branch not found" }, 404);
  const pending = await getPending(branch.id);
  if (!pending) return json({ error: "No pending review" }, 404);
  const head = await headCommit(branch.id);
  if (!head) return json({ error: "No head commit" }, 400);

  const changes = body.changes ?? pending.changes_json;
  const master = await masterContent();
  const posting = branch.jd_text ?? "";
  const assembled = sanitizeDraft(applyReview(head.content, pending.proposed_content, changes), master, posting, await confirmedNumbersMarkdown());
  const analysis = await analyzeContent(assembled, posting, master);
  await updatePendingChanges(branch.id, changes, assembled);

  if (!body.commit) {
    return json({ content: assembled, critic: analysis.critic, fit: analysis.fit, changes });
  }

  const commit = await insertCommit({
    branchId: branch.id,
    parentId: head.id,
    message: body.message?.trim() || "review: accept tailored changes",
    content: assembled,
    author: "user",
    critic: analysis.critic,
    fit: analysis.fit,
    llmPasses: pending.llm_passes,
  });
  await clearPending(branch.id);
  const proposal = await maybeAutoPropose({ branchId: branch.id, previousContent: head.content, commit });
  return json({ commit, critic: analysis.critic, fit: analysis.fit, proposal });
}
