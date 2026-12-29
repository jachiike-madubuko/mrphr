import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import { getBranch, headCommit, masterContent } from "@/lib/store";
import { analyzeContent } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as { branchId?: string; content?: string } | null;
  if (!body?.branchId) return json({ error: "branchId required" }, 400);
  const branch = await getBranch(body.branchId);
  if (!branch) return json({ error: "Branch not found" }, 404);
  const head = await headCommit(branch.id);
  const content = body.content ?? head?.content ?? "";
  const master = await masterContent();
  const posting = branch.jd_text ?? master;
  return json(await analyzeContent(content, posting, master));
}
