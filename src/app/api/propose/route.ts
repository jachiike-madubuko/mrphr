import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import type { ChangeHunk } from "@/lib/diff";
import { createProposal } from "@/lib/roles";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as {
    branchId?: string;
    reason?: string;
    hunks?: ChangeHunk[];
    commitId?: string;
  } | null;
  if (!body?.branchId) return json({ error: "branchId required" }, 400);
  try {
    const proposal = await createProposal({
      sourceBranchId: body.branchId,
      reason: body.reason ?? "",
      hunks: body.hunks,
      sourceCommitId: body.commitId ?? null,
    });
    return json({ proposal });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Could not create proposal" }, 400);
  }
}
