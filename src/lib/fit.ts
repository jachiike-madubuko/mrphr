import { countKeyword, extractKeywords } from "./critic";
import { parseResume } from "./parse-resume";

export type KeywordCoverage = {
  keyword: string;
  count: number;
  status: "missing" | "low" | "ok" | "stuffing";
};

export type FitReport = {
  score: number;
  verdict: string;
  matchedSkills: string[];
  gaps: string[];
  keywords: KeywordCoverage[];
  acronymFlags: string[];
};

const ACRONYM = /\b([A-Z]{2,5})s?\b/g;
const STATE = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC US USA UK AM PM".split(" "));

export function buildFitReport(resume: string, posting: string, master: string): FitReport {
  const keywords = extractKeywords(posting, 5);
  const coverage: KeywordCoverage[] = keywords.map((keyword) => {
    const count = countKeyword(resume, keyword);
    let status: KeywordCoverage["status"] = "ok";
    if (count === 0) status = "missing";
    else if (count < 2) status = "low";
    else if (count > 4) status = "stuffing";
    return { keyword, count, status };
  });

  const masterParsed = parseResume(master);
  const resumeText = resume.toLowerCase();
  const masterHay = [
    masterParsed.summary,
    ...masterParsed.skills,
    ...masterParsed.jobs.flatMap((j) => [j.title, j.company, j.note, ...j.bullets]),
    ...masterParsed.projects,
    ...masterParsed.training,
  ]
    .join(" ")
    .toLowerCase();

  const matchedSkills: string[] = [];
  const gaps: string[] = [];
  for (const kw of keywords) {
    const inResume = resumeText.includes(kw.toLowerCase()) || countKeyword(resume, kw) > 0;
    const inMaster = masterHay.includes(kw.toLowerCase()) || countKeyword(master, kw) > 0;
    if (inResume && inMaster) matchedSkills.push(kw);
    else if (!inMaster) gaps.push(`${kw}: not evidenced in the master; leave as a gap`);
    else if (!inResume) gaps.push(`${kw}: in the master, missing from this branch`);
  }

  const acronymFlags: string[] = [];
  const seen = new Set<string>();
  for (const m of resume.matchAll(ACRONYM)) {
    const acr = m[1];
    if (seen.has(acr) || STATE.has(acr)) continue;
    seen.add(acr);
    const idx = m.index ?? 0;
    const before = resume.slice(Math.max(0, idx - 80), idx);
    if (!before.includes("(") && !new RegExp(`${acr}\\)`).test(resume.slice(idx, idx + acr.length + 2))) {
      if (!/\([^)]*$/.test(before)) acronymFlags.push(acr);
    }
  }

  const hits = coverage.filter((k) => k.status === "ok" || k.status === "low").length;
  const stuffing = coverage.filter((k) => k.status === "stuffing").length;
  const missing = coverage.filter((k) => k.status === "missing").length;
  let score = keywords.length ? Math.round((hits / keywords.length) * 100) : 0;
  score = Math.max(0, score - stuffing * 12 - missing * 8);
  if (gaps.some((g) => g.includes("not evidenced"))) score = Math.min(score, 82);

  let verdict = "Weak match: tailor more from the master, or treat this as a stretch.";
  if (score >= 80) verdict = "Strong match on documented skills. Remaining gaps stay gaps.";
  else if (score >= 60) verdict = "Partial match. Use confirmed facts; do not invent missing skills.";
  else if (score >= 40) verdict = "Thin match. Keep the branch honest and short.";

  return { score, verdict, matchedSkills, gaps, keywords: coverage, acronymFlags };
}
