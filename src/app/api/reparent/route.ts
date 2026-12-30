import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import { reparentJobBranch } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as {
    branchId?: string;
    parentBranchId?: string;
  } | null;
  if (!body?.branchId || !body.parentBranchId) {
    return json({ error: "branchId and parentBranchId required" }, 400);
  }
  try {
    const branch = await reparentJobBranch({ branchId: body.branchId, parentBranchId: body.parentBranchId });
    return json({ branch });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Could not reparent branch" }, 400);
  }
}
