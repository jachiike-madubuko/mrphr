import { ensureSeeded, getBranchByName, headCommit, listBranches, listCommits, updateBranchTracking } from "../src/lib/store";
import { sql } from "../src/lib/db";
import { loadWorkspace } from "../src/lib/workspace";
import { KIMPTON_RESUME } from "../src/data/seed-content";

async function main() {
  await ensureSeeded();
  const branches = await listBranches();
  const master = await getBranchByName("main");
  const kimpton = await getBranchByName("resume/kimpton_catering-sales-services-manager_20261229");
  if (!master || master.kind !== "master" || master.head_commit_id !== "c_main_seed") {
    throw new Error("master seed missing");
  }
  if (!kimpton || kimpton.kind !== "job" || kimpton.head_commit_id !== "c_kimpton_latest") {
    throw new Error("kimpton seed missing");
  }
  if (kimpton.application_stage !== "packet_ready") {
    throw new Error(`kimpton stage should be packet_ready, got ${kimpton.application_stage}`);
  }
  const kimptonCommits = await listCommits(kimpton.id);
  if (kimptonCommits.length !== 2) throw new Error(`expected 2 kimpton commits, got ${kimptonCommits.length}`);
  if (!kimptonCommits[1]?.content.includes("Jachiike Madubuko")) throw new Error("kimpton content missing");

  await sql(
    `insert into branches (id, name, parent_branch_id, parent_commit_id, kind, job_title, company, status)
     values ('br_bot_test','resume/bot_test-role_20261229','br_main','c_main_seed','job','Test Role','Bot Co','active')`,
  );
  await sql(
    `insert into commits (id, branch_id, parent_commit_id, message, author, content)
     values ('c_bot_test','br_bot_test',null,'bot: inserted branch','bot',$1)`,
    [KIMPTON_RESUME],
  );

  const state = await loadWorkspace();
  const botBranch = state.branches.find((b) => b.id === "br_bot_test");
  if (!botBranch) throw new Error("bot branch not visible on reload");
  const botHead = await headCommit("br_bot_test");
  if (!botHead || botHead.author !== "bot" || botHead.id !== "c_bot_test") {
    throw new Error("bot commit was not picked up as HEAD");
  }

  await sql(
    `insert into commits (id, branch_id, parent_commit_id, message, author, content)
     values ('c_bot_follow','br_kimpton_catering_20261229','c_kimpton_latest','bot: follow-up','bot',$1)`,
    [KIMPTON_RESUME],
  );
  const advanced = await headCommit("br_kimpton_catering_20261229");
  if (advanced?.id !== "c_bot_follow") throw new Error("HEAD did not advance to bot follow-up commit");

  const updated = await updateBranchTracking({
    branchId: kimpton.id,
    applicationStage: "applied",
    appliedAt: "2026-12-29",
    closeDate: null,
    applyUrl: kimpton.apply_url,
    nextStep: "Wait for a reply",
  });
  if (updated.application_stage !== "applied" || updated.applied_at !== "2026-12-29") {
    throw new Error("stage update did not persist");
  }

  const numbers = await sql<{ n: string }>("select count(*)::text as n from confirmed_numbers");
  if (Number(numbers[0]?.n ?? 0) < 20) throw new Error("confirmed_numbers seed too small");

  console.log("store ok", {
    branches: branches.length + 1,
    kimptonHead: advanced.id,
    botHead: botHead.id,
    confirmed: numbers[0]?.n,
  });
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
