import { ANTI_SLOP_RULES, CONFIRMED_NUMBERS } from "../data/seed-content";
import type { CriticResult } from "./critic";

export function geminiKey(): string {
  return process.env.GEMINI_API_KEY?.trim() ?? "";
}

export function llmAvailable(): boolean {
  return geminiKey() !== "";
}

const MODELS = ["gemini-2.5-flash", "gemini-2.0-flash", "gemini-1.5-flash"];

async function generateJson(prompt: string): Promise<unknown> {
  const key = geminiKey();
  if (!key) throw new Error("GEMINI_API_KEY is not set");
  let lastError = "Gemini request failed";
  for (const model of MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": key,
      },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: {
          temperature: 0.2,
          responseMimeType: "application/json",
        },
      }),
    });
    if (res.status === 404) {
      lastError = `${model} not found`;
      continue;
    }
    if (!res.ok) {
      lastError = `Gemini HTTP ${res.status}`;
      continue;
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    try {
      return JSON.parse(text);
    } catch {
      const match = text.match(/\{[\s\S]*\}/);
      if (match) return JSON.parse(match[0]);
      lastError = "Gemini returned non-JSON";
    }
  }
  throw new Error(lastError);
}

export async function writerPass(opts: {
  master: string;
  base: string;
  posting: string;
  feedback: string[];
  confirmedNumbers?: string;
}): Promise<{ markdown: string; notes: string[] }> {
  const prompt = `You tailor a resume. Return JSON only: {"markdown": string, "notes": string[]}.

HARD RULES:
- Name on the document is exactly "Jachiike Madubuko".
- Contact line stays exactly: Bozeman, MT · [phone] · [email]
- Never add a street address.
- Never invent or inflate metrics, tools, companies, titles, dates, or credentials.
- Use only facts in the master resume and the confirmed-numbers list.
- If a metric is missing, write [NEEDS_DATA: what?] instead of guessing.
- Never add a parenthetical role clarifier after a job title. Never escalate a role.
- Keep job titles, companies, and dates exactly as in the master.
- Name a specific tool only if the job posting lists it. Otherwise use a generic term (POS, CRM, reporting system).
- Plain verbs. Never use banned words.
- Every experience bullet follows Google XYZ in one line: accomplished X, as measured by Y, by doing Z.
- Single column plain Markdown. No tables, images, or HTML.
- Drop blank/placeholder jobs from a tailored branch.
- Top JD keywords should appear 2-3 times if the master supports them. Never stuff (>4).
- Spell out acronyms on first use.

ANTI-SLOP RULES:
${ANTI_SLOP_RULES}

CONFIRMED NUMBERS:
${opts.confirmedNumbers ?? CONFIRMED_NUMBERS}

MASTER RESUME:
${opts.master}

CURRENT BRANCH TEXT:
${opts.base}

JOB POSTING:
${opts.posting}

CRITIC FEEDBACK TO FIX (empty on first pass):
${opts.feedback.join("\n") || "(none)"}
`;
  const raw = (await generateJson(prompt)) as { markdown?: string; notes?: string[] };
  if (!raw.markdown || typeof raw.markdown !== "string") throw new Error("Writer returned no markdown");
  return { markdown: raw.markdown, notes: Array.isArray(raw.notes) ? raw.notes.map(String) : [] };
}

export async function llmCriticPass(opts: {
  draft: string;
  master: string;
  posting: string;
  deterministic: CriticResult;
}): Promise<CriticResult> {
  const prompt = `You are a pedantic ATS and fact auditor. Return JSON only:
{"approved": bool, "scores": {"factual_integrity":0-100,"anti_slop_compliance":0-100,"keyword_alignment":0-100,"bullet_structure":0-100,"ats_format":0-100}, "actionable_feedback": ["HALLUCINATION: ..."]}
approved=true only when every check passes and feedback is [].
Never approve invented numbers, titles, tools, companies, or dates.
Master and confirmed numbers are the only sources of truth.

MASTER:
${opts.master}

POSTING:
${opts.posting}

DRAFT:
${opts.draft}

DETERMINISTIC CRITIC JSON:
${JSON.stringify(opts.deterministic)}
`;
  const raw = (await generateJson(prompt)) as CriticResult;
  return {
    approved: Boolean(raw.approved) && (!raw.actionable_feedback || raw.actionable_feedback.length === 0),
    scores: raw.scores ?? opts.deterministic.scores,
    actionable_feedback: Array.isArray(raw.actionable_feedback) ? raw.actionable_feedback.map(String) : [],
  };
}
