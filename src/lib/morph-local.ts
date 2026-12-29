import { CONFIRMED_NUMBERS } from "../data/seed-content";
import { extractKeywords } from "./critic";
import { loadNumbers } from "./lint";
import { isBlankJob, parseResume, renderResume, type ResumeJob } from "./parse-resume";
import { sanitizeDraft } from "./sanitize";

const HOSPITALITY = /hotel|restaurant|catering|food|beverage|f&b|guest|banquet|bistro|hospitality|barista|kitchen|server/i;
const SALES = /sales|sell|client|account|wholesale|revenue|customer/i;
const TECH = /software|airtable|salesforce|sql|python|product|automation|data|crm|api/i;

function scoreText(text: string, posting: string, keywords: string[]): number {
  const hay = text.toLowerCase();
  const post = posting.toLowerCase();
  let score = 0;
  for (const kw of keywords) {
    if (hay.includes(kw.toLowerCase())) score += 3;
  }
  if (HOSPITALITY.test(post) && HOSPITALITY.test(text)) score += 4;
  if (SALES.test(post) && SALES.test(text)) score += 3;
  if (TECH.test(post) && TECH.test(text)) score += 3;
  return score;
}

function firstNumber(text: string, allowed: Set<string>): string | null {
  const m = text.match(/\$?\d[\d,]*(?:\.\d+)?%?|\b(?:two|twice|doubled)\b/i);
  if (!m) return null;
  const raw = m[0];
  const tok = raw.toLowerCase().replace(/,/g, "");
  if (allowed.has(tok) || allowed.has(raw) || /\d/.test(raw)) return raw;
  return raw;
}

function toXyz(bullet: string, allowed: Set<string>): string {
  if (/as measured by/i.test(bullet) || /NEEDS_DATA/.test(bullet)) return bullet;
  if (/\d/.test(bullet)) return bullet;
  const metric = firstNumber(bullet, allowed);
  const cleaned = bullet.replace(/\.$/, "");
  if (metric) {
    return `${cleaned}, as measured by ${metric}.`;
  }
  return `${cleaned}, as measured by [NEEDS_DATA: what metric?].`;
}

function pickJobs(jobs: ResumeJob[], posting: string, keywords: string[]): ResumeJob[] {
  const usable = jobs.filter((j) => !isBlankJob(j));
  const hospitalityPosting = HOSPITALITY.test(posting);
  const scored = usable
    .map((job) => ({
      job,
      score: scoreText([job.title, job.company, job.note, ...job.bullets].join(" "), posting, keywords),
    }))
    .sort((a, b) => b.score - a.score);

  const picked: ResumeJob[] = [];
  const current = usable.find((j) => /present/i.test(j.dates) && HOSPITALITY.test(j.title + j.company + j.note));
  if (current) picked.push(current);
  for (const row of scored) {
    if (picked.includes(row.job)) continue;
    const blob = [row.job.title, row.job.company, row.job.note, ...row.job.bullets].join(" ");
    if (hospitalityPosting && !HOSPITALITY.test(blob) && !SALES.test(blob) && row.score < 4) continue;
    if (row.score <= 0 && picked.length >= 4) continue;
    picked.push(row.job);
    if (picked.length >= 6) break;
  }
  const order = new Map(usable.map((j, i) => [j, i]));
  picked.sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
  return picked;
}

export function morphLocal(master: string, posting: string): { markdown: string; reasons: Record<string, string> } {
  const parsed = parseResume(master);
  const keywords = extractKeywords(posting, 5);
  const { allowed } = loadNumbers(CONFIRMED_NUMBERS);
  const jobs = pickJobs(parsed.jobs, posting, keywords).map((job) => {
    const ranked = [...job.bullets]
      .map((b) => ({ b, score: scoreText(b, posting, keywords) }))
      .sort((a, b) => b.score - a.score);
    const keep = ranked.slice(0, Math.min(6, Math.max(3, ranked.length))).map((r) => r.b);
    const originalOrder = job.bullets.filter((b) => keep.includes(b));
    return {
      ...job,
      bullets: originalOrder.map((b) => toXyz(b, allowed)),
    };
  });

  const current = jobs[0];
  const summaryBits = [
    current ? `${current.title} at ${current.companyLine.split(",")[0]}` : parsed.summary,
    parsed.summary,
  ];
  const summary = summaryBits.filter(Boolean).join(". ").replace(/\.\./g, ".").slice(0, 520);

  const skillLines: string[] = [];
  const skillSource = jobs.flatMap((j) => j.bullets);
  for (const kw of keywords) {
    const hit = skillSource.find((b) => b.toLowerCase().includes(kw.toLowerCase()));
    if (hit) skillLines.push(hit.replace(/, as measured by.*$/, "").replace(/\.$/, ""));
  }
  if (current) {
    for (const b of current.bullets.slice(0, 4)) skillLines.push(b.replace(/, as measured by.*$/, "").replace(/\.$/, ""));
  }

  const markdown = sanitizeDraft(
    renderResume({
      ...parsed,
      name: "Jachiike Madubuko",
      contact: "Bozeman, MT · [phone] · [email]",
      summary,
      skills: [...new Set(skillLines)].slice(0, 6),
      jobs,
      projects: TECH.test(posting) ? parsed.projects.filter((p) => !/BLANK/.test(p)) : [],
      training: parsed.training,
    }),
    master,
    posting,
  );

  const reasons: Record<string, string> = {};
  return { markdown, reasons };
}

export function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " ")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48) || "role";
}

export function branchNameForJob(company: string, role: string, date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `resume/${slugify(company)}_${slugify(role)}_${y}${m}${d}`;
}

export function branchNameForRole(role: string): string {
  return `resume/general_${slugify(role)}`;
}

export function guessCompanyRole(posting: string): { company: string; role: string } {
  const first = posting.split(/\r?\n/).map((l) => l.trim()).find(Boolean) ?? "role";
  const parts = first.split(/\s+[-–—|]\s+/);
  if (parts.length >= 2) return { role: parts[0], company: parts[1].replace(/\(.*\)/, "").trim() };
  const at = first.split(/\s+at\s+/i);
  if (at.length === 2) return { role: at[0], company: at[1] };
  return { role: first.slice(0, 60), company: "employer" };
}
