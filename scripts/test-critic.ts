import { CONFIRMED_NUMBERS, KIMPTON_POSTING, KIMPTON_RESUME, KIMPTON_RESUME_V1, MASTER_RESUME } from "../src/data/seed-content";
import { runCritic } from "../src/lib/critic";
import { morphLocal } from "../src/lib/morph-local";

const latest = runCritic(KIMPTON_RESUME, KIMPTON_POSTING, MASTER_RESUME, CONFIRMED_NUMBERS);
const v1 = runCritic(KIMPTON_RESUME_V1, KIMPTON_POSTING, MASTER_RESUME, CONFIRMED_NUMBERS);
console.log("latest approved", latest.approved, latest.actionable_feedback);
console.log("v1 approved", v1.approved, v1.actionable_feedback.slice(0, 3));
const local = morphLocal(MASTER_RESUME, KIMPTON_POSTING);
const localCritic = runCritic(local.markdown, KIMPTON_POSTING, MASTER_RESUME, CONFIRMED_NUMBERS);
console.log("local morph approved", localCritic.approved);
console.log(local.markdown.split("\n").slice(0, 20).join("\n"));
if (!latest.approved) process.exitCode = 1;
