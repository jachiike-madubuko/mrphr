import { json, requireViewer } from "@/lib/auth";
import { listCommits } from "@/lib/store";
import { loadWorkspace } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const url = new URL(request.url);
  const branchId = url.searchParams.get("branchId");
  const state = await loadWorkspace(branchId);
  const active = state.branches.find((b) => b.id === branchId) ?? state.branches.find((b) => b.kind !== "master") ?? state.branches[0];
  const commits = active ? await listCommits(active.id) : [];
  return json({
    viewer: { name: identity.kind === "person" ? identity.name : identity.name, simulated: identity.simulated },
    ...state,
    activeBranchId: active?.id ?? null,
    commits,
  });
}
