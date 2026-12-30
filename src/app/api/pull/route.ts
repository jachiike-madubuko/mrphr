import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import { applyRolePull } from "@/lib/roles";
import type { PullHunk } from "@/lib/role-diff";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as {
    branchId?: string;
    hunks?: PullHunk[];
  } | null;
  if (!body?.branchId) return json({ error: "branchId required" }, 400);
  try {
    const commit = await applyRolePull({ branchId: body.branchId, hunks: body.hunks ?? [] });
    return json({ commit });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Could not pull role changes" }, 400);
  }
}
