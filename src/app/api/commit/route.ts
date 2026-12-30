import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import { maybeAutoPropose } from "@/lib/roles";
import { sanitizeDraft } from "@/lib/sanitize";
import { confirmedNumbersMarkdown, getBranch, headCommit, insertCommit, masterContent } from "@/lib/store";
import { analyzeContent } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as {
    branchId?: string;
    content?: string;
    message?: string;
  } | null;
  if (!body?.branchId || typeof body.content !== "string") return json({ error: "branchId and content required" }, 400);
  if (body.content.length > 80_000) return json({ error: "Resume text is too long" }, 400);
  const branch = await getBranch(body.branchId);
  if (!branch) return json({ error: "Branch not found" }, 404);
  const head = await headCommit(branch.id);
  const master = branch.kind === "master" ? body.content : await masterContent();
  const posting = branch.jd_text ?? master;
  const content = branch.kind === "master" ? body.content : sanitizeDraft(body.content, master, posting, await confirmedNumbersMarkdown());
  const analysis = await analyzeContent(content, posting, master);
  const previous = head?.content ?? content;
  const commit = await insertCommit({
    branchId: branch.id,
    parentId: head?.id ?? null,
    message: body.message?.trim() || "edit: inline resume change",
    content,
    author: "user",
    critic: analysis.critic,
    fit: analysis.fit,
  });
  const proposal = await maybeAutoPropose({ branchId: branch.id, previousContent: previous, commit });
  return json({ commit, proposal });
}
