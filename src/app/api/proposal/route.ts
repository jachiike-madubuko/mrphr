import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import type { ChangeHunk } from "@/lib/diff";
import { reviewProposal } from "@/lib/roles";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const body = (await request.json().catch(() => null)) as {
    proposalId?: string;
    accept?: boolean;
    changes?: ChangeHunk[];
    note?: string;
  } | null;
  if (!body?.proposalId) return json({ error: "proposalId required" }, 400);
  try {
    const result = await reviewProposal({
      proposalId: body.proposalId,
      accept: Boolean(body.accept),
      changes: body.changes,
      note: body.note ?? null,
    });
    return json(result);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Could not review proposal" }, 400);
  }
}
