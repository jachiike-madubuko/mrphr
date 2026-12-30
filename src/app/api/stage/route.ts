import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import { isApplicationStage } from "@/lib/stages";
import { getBranch, updateBranchTracking } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as {
    branchId?: string;
    applicationStage?: string;
    appliedAt?: string | null;
    closeDate?: string | null;
    applyUrl?: string | null;
    nextStep?: string | null;
  } | null;
  if (!body?.branchId) return json({ error: "branchId required" }, 400);
  if (!body.applicationStage || !isApplicationStage(body.applicationStage)) {
    return json({ error: "applicationStage must be saved, packet_ready, applied, interview, offer, or closed" }, 400);
  }
  const branch = await getBranch(body.branchId);
  if (!branch) return json({ error: "Branch not found" }, 404);
  if (branch.kind === "master") return json({ error: "The master branch has no application stage to change." }, 400);
  try {
    const updated = await updateBranchTracking({
      branchId: branch.id,
      applicationStage: body.applicationStage,
      appliedAt: body.appliedAt,
      closeDate: body.closeDate,
      applyUrl: body.applyUrl,
      nextStep: body.nextStep,
    });
    return json({ branch: updated });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Could not update stage" }, 400);
  }
}
