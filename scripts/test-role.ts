import { applyHunksToRole, applyPullHunks, overlappingRoleHunks, threeWayPull } from "../src/lib/role-diff";
import { hunksFromDiff, diffLines } from "../src/lib/diff";
import {
  createBranch,
  ensureSeeded,
  getBranchByName,
  headCommit,
  insertCommit,
  listBranches,
  reparentJobBranch,
  updateBranchTracking,
} from "../src/lib/store";
import { sql } from "../src/lib/db";
import { applyRolePull, createProposal, loadPullState, maybeAutoPropose, resolveMorphParent, reviewProposal } from "../src/lib/roles";
import { loadWorkspace } from "../src/lib/workspace";
import { runCritic } from "../src/lib/critic";
import { MASTER_RESUME } from "../src/data/seed-content";

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

async function main() {
  const roleOld = "alpha\nkeep me\nshared line\nomega";
  const roleNew = "alpha\nkeep me\nshared line improved\nomega";
  const jobClean = "alpha\nkeep me\nshared line\njob only\nomega";
  const jobConflict = "alpha\nkeep me\nshared line edited on job\nomega";

  const clean = threeWayPull(roleOld, roleNew, jobClean);
  assert(clean.length === 1 && !clean[0].conflict && clean[0].accepted, "clean role change should be an accepted hunk");
  const pulled = applyPullHunks(jobClean, clean);
  assert(pulled.includes("shared line improved"), "clean pull should take the role line");
  assert(pulled.includes("job only"), "clean pull should keep job-only lines");

  const conflict = threeWayPull(roleOld, roleNew, jobConflict);
  assert(conflict.length === 1 && conflict[0].conflict, "diverged job line should be a conflict");
  const kept = applyPullHunks(jobConflict, conflict.map((h) => ({ ...h, accepted: false })));
  assert(kept.includes("shared line edited on job"), "rejected conflict should keep the job line");

  const overlap = overlappingRoleHunks(jobClean, jobClean.replace("shared line", "shared line better"), roleOld);
  assert(overlap.length === 1, "user edit of a shared role line should auto-suggest");
  const proposed = applyHunksToRole(roleOld, overlap);
  assert(proposed.includes("shared line better"), "proposal should rewrite the role line");

  const jobOnly = overlappingRoleHunks(jobClean, `${jobClean}\nbrand new job line`, roleOld);
  assert(jobOnly.length === 0, "job-only additions should not auto-suggest");

  await ensureSeeded();
  const master = await getBranchByName("main");
  const kimpton = await getBranchByName("resume/kimpton_catering-sales-services-manager_20261229");
  assert(master && kimpton, "seed branches missing");
  assert(kimpton.parent_branch_id === master.id, "existing jobs stay parented to master until the bot reparents");

  const critic = runCritic(MASTER_RESUME, "role resume", MASTER_RESUME, "");
  const role = await createBranch({
    name: "resume/role_hotel-front-desk-night-audit",
    kind: "general",
    parentId: master.id,
    parentCommitId: master.head_commit_id,
    jobTitle: "Hotel front desk night audit",
    content: MASTER_RESUME,
    message: "bot: role branch for tests",
    author: "bot",
    critic,
    fit: { score: 0, verdict: "test", matchedSkills: [], gaps: [], keywords: [], acronymFlags: [] },
  });

  const resolved = await resolveMorphParent(role.branch.id);
  assert(resolved.base === MASTER_RESUME, "morph from a role should start at the role HEAD");
  assert(resolved.parent?.id === role.branch.id, "job spun from a role should parent to the role");

  const moved = await reparentJobBranch({ branchId: kimpton.id, parentBranchId: role.branch.id });
  assert(moved.parent_branch_id === role.branch.id, "reparent should point the job at the role");
  assert(moved.parent_commit_id === role.commit.id, "reparent should record the role HEAD commit");
  assert(moved.synced_role_commit_id === role.commit.id, "reparent should mark the job synced to the role HEAD");

  const jobHead = await headCommit(kimpton.id);
  assert(jobHead, "kimpton head missing");
  const edited = `${jobHead.content}\nNight audit desk coverage noted for this hotel.`;
  const userCommit = await insertCommit({
    branchId: kimpton.id,
    parentId: jobHead.id,
    message: "edit: job-only note",
    content: edited,
    author: "user",
    critic,
  });
  const auto = await maybeAutoPropose({
    branchId: kimpton.id,
    previousContent: jobHead.content,
    commit: userCommit,
  });
  assert(!auto, "job-only line should not auto-propose");

  const masterBullet = MASTER_RESUME.split("\n").find((line) => line.startsWith("- Lead about 16 staff"));
  assert(masterBullet, "master bullet missing");
  const withShared = edited.includes(masterBullet) ? edited : `${edited}\n${masterBullet}`;
  let sharedParent = userCommit.id;
  let sharedPrevious = edited;
  if (withShared !== edited) {
    const planted = await insertCommit({
      branchId: kimpton.id,
      parentId: userCommit.id,
      message: "edit: plant a role line on the job",
      content: withShared,
      author: "user",
      critic,
    });
    sharedParent = planted.id;
    sharedPrevious = withShared;
  }
  const sharedAfter = `${masterBullet} Role-worthy rewrite.`;
  const sharedCommit = await insertCommit({
    branchId: kimpton.id,
    parentId: sharedParent,
    message: "edit: rewrite a shared bullet",
    content: sharedPrevious.replace(masterBullet, sharedAfter),
    author: "user",
    critic,
  });
  const suggested = await maybeAutoPropose({
    branchId: kimpton.id,
    previousContent: sharedPrevious,
    commit: sharedCommit,
  });
  assert(suggested, "editing a line that exists on the role should auto-create a proposal");

  const manual = await createProposal({
    sourceBranchId: kimpton.id,
    reason: "Filled a hotel-specific bullet that the role should keep.",
    hunks: hunksFromDiff(diffLines(MASTER_RESUME, sharedCommit.content)).slice(0, 1),
  });
  assert(manual.status === "pending", "manual proposal should be pending");

  const accepted = await reviewProposal({ proposalId: suggested.id, accept: true, note: "Keep this on the role." });
  assert(accepted.commit?.author === "user", "accepting a proposal should commit as user");
  const roleHead = await headCommit(role.branch.id);
  assert(roleHead?.id === accepted.commit?.id, "role HEAD should move to the accepted proposal");

  const pull = await loadPullState((await getBranchByName(kimpton.name))!);
  assert(pull?.status === "pull", "packet_ready job should see a role pull after the role commit");

  await updateBranchTracking({
    branchId: kimpton.id,
    applicationStage: "applied",
    appliedAt: "2026-12-29",
  });
  const locked = await loadPullState((await getBranchByName(kimpton.name))!);
  assert(locked?.status === "locked", "applied jobs stay frozen");
  let froze = false;
  try {
    await applyRolePull({ branchId: kimpton.id, hunks: pull?.hunks ?? [] });
  } catch {
    froze = true;
  }
  assert(froze, "applied jobs must refuse a role pull");

  const state = await loadWorkspace(role.branch.id);
  assert(state.role.aggregates, "role page should include aggregates");
  await createBranch({
    name: "resume/master-child_test-role_20261230",
    kind: "job",
    parentId: master.id,
    parentCommitId: master.head_commit_id,
    company: "Master Child",
    jobTitle: "Test Role",
    content: MASTER_RESUME,
    message: "bot: job still parented to master",
    author: "bot",
    critic,
    fit: { score: 0, verdict: "test", matchedSkills: [], gaps: [], keywords: [], acronymFlags: [] },
  });
  const jobs = (await listBranches()).filter((b) => b.kind === "job");
  assert(jobs.some((b) => b.parent_branch_id === master.id), "UI data still includes jobs parented to master");
  assert(jobs.some((b) => b.parent_branch_id === role.branch.id), "reparented jobs sit under the role");

  const proposals = await sql<{ n: string }>("select count(*)::text as n from role_proposals");
  assert(Number(proposals[0]?.n ?? 0) >= 2, "proposals should persist");

  console.log("role layer ok", {
    role: role.branch.name,
    proposal: suggested.id,
    pull: pull?.status,
    locked: locked?.status,
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
