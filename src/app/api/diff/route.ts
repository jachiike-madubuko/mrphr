import { json, requireViewer } from "@/lib/auth";
import { diffLines, sideBySide } from "@/lib/diff";
import { ensureSeeded, getCommit } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  await ensureSeeded();
  const url = new URL(request.url);
  const fromId = url.searchParams.get("from") ?? "";
  const toId = url.searchParams.get("to") ?? "";
  const from = await getCommit(fromId);
  const to = await getCommit(toId);
  if (!from || !to) return json({ error: "Both commits are required" }, 400);
  return json({
    from,
    to,
    inline: diffLines(from.content, to.content),
    side: sideBySide(from.content, to.content),
  });
}
