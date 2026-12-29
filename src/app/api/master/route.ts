import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import { getBranchByName, headCommit, insertCommit, masterContent } from "@/lib/store";
import { analyzeContent } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as { content?: string; message?: string } | null;
  if (!body?.content || body.content.trim().length < 20) return json({ error: "Paste a Markdown master resume." }, 400);
  if (!body.content.includes("Jachiike Madubuko")) {
    return json({ error: 'Master name must be exactly "Jachiike Madubuko".' }, 400);
  }
  const master = await getBranchByName("main");
  if (!master) return json({ error: "Master branch missing" }, 500);
  const head = await headCommit(master.id);
  const analysis = await analyzeContent(body.content, body.content, body.content);
  const commit = await insertCommit({
    branchId: master.id,
    parentId: head?.id ?? null,
    message: body.message?.trim() || "edit: update master resume",
    content: body.content,
    author: "user",
    critic: analysis.critic,
    fit: analysis.fit,
  });
  return json({ commit, master: await masterContent() });
}
