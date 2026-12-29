import { CONFIRMED_NUMBERS } from "../data/seed-content";
import { runCritic, type CriticResult } from "./critic";
import { diffLines, hunksFromDiff, type ChangeHunk } from "./diff";
import { buildFitReport, type FitReport } from "./fit";
import { llmAvailable, llmCriticPass, writerPass } from "./llm";
import { morphLocal } from "./morph-local";
import { sanitizeDraft } from "./sanitize";

export type LlmPassRecord = {
  pass: number;
  writerNotes: string[];
  deterministic: CriticResult;
  llmCritic: CriticResult | null;
};

export type MorphResult = {
  markdown: string;
  changes: ChangeHunk[];
  critic: CriticResult;
  fit: FitReport;
  llmPasses: LlmPassRecord[];
  usedLlm: boolean;
  warning: string | null;
};

export async function morphResume(opts: {
  master: string;
  base: string;
  posting: string;
  confirmedNumbers?: string;
}): Promise<MorphResult> {
  const confirmed = opts.confirmedNumbers ?? CONFIRMED_NUMBERS;
  const llmPasses: LlmPassRecord[] = [];
  let usedLlm = false;
  let warning: string | null = null;
  let markdown = "";

  if (llmAvailable()) {
    usedLlm = true;
    let feedback: string[] = [];
    let draft = opts.base;
    try {
      for (let pass = 1; pass <= 3; pass++) {
        const written = await writerPass({
          master: opts.master,
          base: draft,
          posting: opts.posting,
          feedback,
          confirmedNumbers: confirmed,
        });
        draft = sanitizeDraft(written.markdown, opts.master, opts.posting, confirmed);
        const deterministic = runCritic(draft, opts.posting, opts.master, confirmed);
        let llmCritic: CriticResult | null = null;
        try {
          llmCritic = await llmCriticPass({
            draft,
            master: opts.master,
            posting: opts.posting,
            deterministic,
          });
        } catch (error) {
          warning = error instanceof Error ? error.message : "LLM critic failed";
        }
        llmPasses.push({ pass, writerNotes: written.notes, deterministic, llmCritic });
        markdown = draft;
        const approved = deterministic.approved && (llmCritic ? llmCritic.approved : true);
        if (approved) break;
        feedback = [
          ...deterministic.actionable_feedback,
          ...(llmCritic?.actionable_feedback ?? []),
        ];
      }
    } catch (error) {
      warning = error instanceof Error ? error.message : "Writer failed";
      usedLlm = false;
    }
  }

  if (!markdown) {
    markdown = morphLocal(opts.master, opts.posting).markdown;
    const deterministic = runCritic(markdown, opts.posting, opts.master, confirmed);
    llmPasses.push({ pass: 1, writerNotes: ["Deterministic morph; no Gemini key or writer failed."], deterministic, llmCritic: null });
  }

  markdown = sanitizeDraft(markdown, opts.master, opts.posting, confirmed);
  const critic = runCritic(markdown, opts.posting, opts.master, confirmed);
  const fit = buildFitReport(markdown, opts.posting, opts.master);
  const changes = hunksFromDiff(diffLines(opts.base, markdown));
  return { markdown, changes, critic, fit, llmPasses, usedLlm, warning };
}
