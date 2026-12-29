/** Port of uploads/lint.py. Deterministic résumé checks; no network. */

export const BANNED = [
  "spearheaded", "spearhead", "leveraged", "leverage", "leveraging", "orchestrated", "orchestrate",
  "utilized", "utilize", "utilizing", "championed", "champion", "synergized", "synergy", "cross-functional synergy",
  "dynamic", "robust", "innovative", "cutting-edge", "cutting edge", "passionate",
  "results-driven", "results driven", "results-oriented", "results oriented",
  "detail-oriented", "detail oriented", "proven track record", "self-starter", "self starter",
  "thought leader", "seasoned", "comprehensive", "facilitate", "facilitated", "facilitating",
  "delve", "harness", "harnessed", "seamless", "seamlessly", "transformative", "pivotal",
  "game-changer", "game changer", "revolutionize", "revolutionized", "unlock", "testament",
  "landscape", "tapestry", "fast-paced environment", "fast paced environment", "diverse range of",
];

export const VAGUE_WARN = ["strategic", "strategically"];

export const RESULT_PATTERNS = [
  /\bresulting in\b/i,
  /\bwhich resulted in\b/i,
  /\bresulted in\b/i,
  /\bleading to\b/i,
  /\bwhich led to\b/i,
];

export const TOOL_NAMES = [
  "Oracle Simphony", "Simphony", "Airtable", "Sysco", "Reeco", "Bubble.io", "Bubble",
  "Salesforce", "PostgreSQL", "Postgres", "Microsoft Office", "Microsoft Excel", "Excel",
  "Outlook", "Opera", "Fosse", "Marriott", "Toast", "Aloha", "Square", "Clover", "HotSchedules",
  "7shifts", "When I Work", "ADP", "Paycom", "UKG", "Kronos", "QuickBooks", "SAP", "Workday",
  "Scrapy", "BigQuery", "Streamlit", "Miro", "Selenium", "Python", "SQL", "Tableau", "HubSpot",
  "Zendesk", "Slack", "Asana", "Trello", "Jira", "Notion", "Google Sheets", "Google Workspace",
  "ChatGPT", "OpenAI", "Dayforce", "OnQ", "Lightspeed", "TouchBistro",
];

export const TOOL_SKIP = new Set(["Marriott"]);

const LABEL_WORDS = /(?:part[- ]time|full[- ]time|temporary|seasonal|contract|remote|hybrid|on[- ]site|overnight|per diem|prn)/i;

const WORD_NUMBERS: Record<string, string> = {
  one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7",
  eight: "8", nine: "9", ten: "10", twice: "twice", doubled: "doubled",
  tripled: "tripled", half: "half", dozen: "dozen",
};

const MONTHS = "(?:January|February|March|April|May|June|July|August|September|October|November|December)";

export type FindingLevel = "FAIL" | "WARN";

export class Finding {
  constructor(
    public level: FindingLevel,
    public rule: string,
    public line: number,
    public text: string,
  ) {}
}

export function stripComments(text: string): string {
  return text.replace(/<!--[\s\S]*?-->/g, (m) => "\n".repeat((m.match(/\n/g) ?? []).length));
}

export function normNumber(tok: string): string {
  return tok.trim().toLowerCase().replace(/[.,;:)]+$/g, "").replace(/,/g, "").replace(/–/g, "-");
}

export function loadNumbers(markdown: string): { allowed: Set<string>; never: Set<string>; ask: string[] } {
  const allowed = new Set<string>();
  const never = new Set<string>();
  const ask: string[] = [];
  let section: "allowed" | "never" | "ask" | null = null;
  for (const raw of markdown.split(/\r?\n/)) {
    const line = raw.trim();
    if (line.startsWith("#")) {
      const low = line.toLowerCase();
      if (low.includes("never use")) section = "never";
      else if (low.includes("ask jah")) section = "ask";
      else if (low.includes("allowed")) section = "allowed";
      continue;
    }
    const m = line.match(/^-\s+(\S+)/);
    if (!m) continue;
    const tok = normNumber(m[1]);
    if (section === "allowed") allowed.add(tok);
    else if (section === "never") never.add(tok);
    else if (section === "ask") ask.push(line.slice(2));
  }
  return { allowed, never, ask };
}

export function extractNumbersFromText(text: string): Set<string> {
  const found = new Set<string>();
  const clean = stripComments(text);
  for (const line of clean.split(/\r?\n/)) {
    if (isAddressLine(line) || isDateLine(line)) continue;
    const stripped = line.replace(/\[(?:phone|email)\]/g, "").replace(/https?:\/\/\S+/g, "");
    for (const m of stripped.matchAll(NUM_RE)) {
      const tok = normNumber(m[0].replace(/ /g, ""));
      if (!tok || tok === "$" || tok === "%") continue;
      const bare = tok.replace(/^\$/, "").replace(/[%+k]$/g, "");
      if (/^(19|20)\d{2}$/.test(bare) && !tok.startsWith("$") && !tok.includes("%")) continue;
      found.add(tok);
    }
  }
  return found;
}

function isAddressLine(line: string): boolean {
  const s = line.trim();
  if (/^\d+\s+[A-Za-z]/.test(s) && !s.startsWith("- ")) return true;
  if (/\b[A-Z]{2}\s+\d{5}\b/.test(s)) return true;
  return false;
}

function isDateLine(line: string): boolean {
  return new RegExp("^\\s*" + MONTHS + "\\s+\\d{1,2},\\s+\\d{4}\\s*$").test(line);
}

function wordBound(w: string): RegExp {
  return new RegExp("(?<![\\w-])" + escapeRegExp(w) + "(?![\\w-])", "i");
}

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function checkBanned(lines: string[], out: Finding[]): void {
  lines.forEach((line, idx) => {
    const i = idx + 1;
    const low = line.toLowerCase();
    for (const w of BANNED) {
      if (wordBound(w).test(low)) out.push(new Finding("FAIL", "banned-word", i, `"${w}"`));
    }
    for (const w of VAGUE_WARN) {
      if (new RegExp("\\b" + w + "\\b", "i").test(low)) {
        out.push(new Finding("WARN", "vague-word", i, `"${w}" (banned when vague)`));
      }
    }
  });
}

export function checkName(lines: string[], out: Finding[]): void {
  lines.forEach((line, idx) => {
    const i = idx + 1;
    if (/\bJah\b/.test(line)) {
      out.push(new Finding("FAIL", "nickname", i, '"Jah" used; the name is "Jachiike Madubuko" only'));
    }
    const m = line.match(/Jachiike\s+["“'(]\s*\w+/);
    if (m) out.push(new Finding("FAIL", "nickname", i, `nickname in name: "${m[0]}"`));
  });
}

export function checkResulting(lines: string[], out: Finding[]): void {
  lines.forEach((line, idx) => {
    const i = idx + 1;
    for (const p of RESULT_PATTERNS) {
      const m = line.match(p);
      if (m) {
        out.push(new Finding("WARN", "resulting-in", i, `"${m[0]}": rephrase as XYZ (accomplished X, as measured by Y, by doing Z)`));
      }
    }
    if (/^\s*[-*•]\s+/.test(line) && !/\d|NEEDS_DATA/.test(line)) {
      out.push(new Finding("WARN", "xyz-metric", i, "bullet has no confirmed number (Y); add one from confirmed-numbers.md or [NEEDS_DATA: metric?]"));
    }
  });
}

export function checkTools(lines: string[], posting: string | null, out: Finding[]): void {
  const post = posting !== null ? posting.toLowerCase() : null;
  lines.forEach((line, idx) => {
    const i = idx + 1;
    for (const tool of TOOL_NAMES) {
      if (TOOL_SKIP.has(tool)) continue;
      const re = new RegExp("(?<![\\w.])" + escapeRegExp(tool) + "(?![\\w])", "i");
      if (!re.test(line)) continue;
      const contained = TOOL_NAMES.some(
        (t) => t !== tool && t.toLowerCase().includes(tool.toLowerCase()) && new RegExp(escapeRegExp(t), "i").test(line),
      );
      if (contained) continue;
      if (post === null) {
        out.push(new Finding("WARN", "tool-name", i, `"${tool}": no posting given; keep only if the posting lists it`));
      } else if (!post.includes(tool.toLowerCase())) {
        out.push(new Finding("FAIL", "tool-name", i, `"${tool}" is not named in the posting; describe it generically`));
      }
    }
  });
}

export function checkLabels(lines: string[], out: Finding[]): void {
  lines.forEach((line, idx) => {
    const i = idx + 1;
    for (const m of line.matchAll(/\(([^)]*)\)/g)) {
      if (LABEL_WORDS.test(m[1])) {
        out.push(new Finding("FAIL", "posting-label", i, `posting label copied: "(${m[1]})"`));
      }
    }
    if (/\blisted as\b/i.test(line)) {
      out.push(new Finding("FAIL", "posting-label", i, '"listed as": copied posting title wording'));
    }
  });
}

export function checkPlaceholders(lines: string[], out: Finding[]): void {
  lines.forEach((line, idx) => {
    const i = idx + 1;
    for (const m of line.matchAll(/\[(NEEDS_DATA|PENDING NUMBER|PENDING|BLANK|TODO|TBD|confirm)[^\]]*\]/gi)) {
      out.push(new Finding("FAIL", "placeholder", i, `unfilled marker ${m[0]}`));
    }
  });
}

export const NUM_RE = /\$?\d[\d,]*(?:\.\d+)?(?:\s*[kK](?![A-Za-z]))?(?:\+)?%?/g;

export function checkNumbers(
  lines: string[],
  allowed: Set<string>,
  never: Set<string>,
  out: Finding[],
  masterNumbers?: Set<string>,
): void {
  lines.forEach((line, idx) => {
    const i = idx + 1;
    if (isAddressLine(line) || isDateLine(line)) return;
    const clean = line.replace(/\[(?:phone|email)\]/g, "").replace(/https?:\/\/\S+/g, "");
    for (const m of clean.matchAll(NUM_RE)) {
      const tok = normNumber(m[0].replace(/ /g, ""));
      if (!tok || tok === "$" || tok === "%") continue;
      const bare = tok.replace(/^\$/, "").replace(/[%+k]$/g, "");
      if (/^(19|20)\d{2}$/.test(bare) && !tok.startsWith("$") && !tok.includes("%")) continue;
      const inMaster = masterNumbers?.has(tok) || masterNumbers?.has(bare);
      if (never.has(tok) || never.has(bare)) {
        out.push(new Finding("FAIL", "unconfirmed-number", i, `"${m[0].trim()}" is on the never-use list`));
      } else if (!allowed.has(tok) && !inMaster) {
        out.push(new Finding("FAIL", "unknown-number", i, `"${m[0].trim()}" is not in the master or confirmed-numbers.md; confirm with Jah or cut it`));
      }
    }
    for (const m of clean.matchAll(/\b(\d+)\s*\/\s*(\d+)\b/g)) {
      const pair = `${m[1]}/${m[2]}`;
      if (never.has(pair)) {
        out.push(new Finding("FAIL", "unconfirmed-number", i, `"${pair}" is on the never-use list`));
      }
    }
    for (const [w, val] of Object.entries(WORD_NUMBERS)) {
      if (new RegExp("\\b" + w + "\\b", "i").test(clean)) {
        if (never.has(val)) out.push(new Finding("FAIL", "unconfirmed-number", i, `"${w}"`));
        else if (!allowed.has(val) && val !== "1" && !(masterNumbers?.has(val))) {
          out.push(new Finding("WARN", "word-number", i, `"${w}": spelled-out number not in confirmed-numbers.md; check it`));
        }
      }
    }
  });
}

type BulletGroup = [string, Array<[number, number]>];

export function bulletGroups(lines: string[]): BulletGroup[] {
  const groups: BulletGroup[] = [];
  let currentName: string | null = null;
  let current: Array<[number, number]> = [];
  let inExperience = false;
  lines.forEach((line, idx) => {
    const i = idx + 1;
    const s = line.trim();
    if (s.startsWith("## ")) {
      if (current.length) groups.push([currentName ?? "", current]);
      current = [];
      const section = s.slice(3).trim().toLowerCase();
      inExperience = ["experience", "earlier experience", "projects"].includes(section);
      currentName = s.slice(3).trim();
      return;
    }
    if (inExperience && s.startsWith("**")) {
      if (current.length) groups.push([currentName ?? "", current]);
      current = [];
      currentName = s.replace(/\*/g, "").slice(0, 70);
      return;
    }
    if (/^[-*•] /.test(s) || s.startsWith("- ") || s.startsWith("* ") || s.startsWith("• ")) {
      current.push([i, s.slice(2).split(/\s+/).filter(Boolean).length]);
    }
  });
  if (current.length) groups.push([currentName ?? "", current]);
  return groups;
}

export function checkBulletLengths(lines: string[], out: Finding[]): void {
  for (const [name, bullets] of bulletGroups(lines)) {
    if (bullets.length < 3) continue;
    const lengths = bullets.map(([, n]) => n);
    if (new Set(lengths).size === 1) {
      out.push(new Finding("FAIL", "bullet-length", bullets[0][0], `"${name}": all ${bullets.length} bullets are ${lengths[0]} words`));
      continue;
    }
    let run = 1;
    for (let k = 1; k < lengths.length; k++) {
      run = lengths[k] === lengths[k - 1] ? run + 1 : 1;
      if (run === 3) {
        out.push(new Finding("WARN", "bullet-length", bullets[0][0], `"${name}": 3 bullets in a row are ${lengths[k]} words each ${JSON.stringify(lengths)}`));
        break;
      }
    }
  }
  for (const [name, bullets] of bulletGroups(lines)) {
    if (bullets.length < 3) continue;
    const firsts = bullets.map(([i]) => {
      const words = lines[i - 1].trim().slice(2).split(/\s+/);
      return words[0] ? words[0].toLowerCase().replace(/[.,]$/, "") : "";
    });
    for (let k = 0; k < firsts.length - 2; k++) {
      if (firsts[k] && firsts[k] === firsts[k + 1] && firsts[k] === firsts[k + 2]) {
        out.push(new Finding("WARN", "bullet-structure", bullets[k][0], `"${name}": 3 bullets in a row start with "${firsts[k]}"`));
        break;
      }
    }
  }
}

export function checkEducation(lines: string[], out: Finding[]): void {
  lines.forEach((line, idx) => {
    if (/high school diploma|\bGED\b/i.test(line)) {
      out.push(new Finding("WARN", "education", idx + 1, "high school diploma line; Jah's education is MSU Computer Science coursework, 2013-2018"));
    }
  });
}

export function checkCash(lines: string[], out: Finding[]): void {
  lines.forEach((line, idx) => {
    if (/\b(cash drawers?|house bank|deposits?|cash handling|handled cash|balance[sd]? (the )?cash)\b/i.test(line)) {
      out.push(new Finding("WARN", "unconfirmed-fact", idx + 1, "cash or deposit handling is not confirmed (retracted Dec 26, 2026)"));
    }
  });
}

export type LintResult = {
  status: "PASS" | "FAIL";
  fails: Finding[];
  warns: Finding[];
  findings: Finding[];
};

export function lintDraft(
  draft: string,
  opts: { posting?: string | null; numbersMarkdown: string; master?: string; strict?: boolean },
): LintResult {
  const text = stripComments(draft);
  const { allowed, never } = loadNumbers(opts.numbersMarkdown);
  const masterNumbers = opts.master ? extractNumbersFromText(opts.master) : undefined;
  const lines = text.split(/\r?\n/);
  const out: Finding[] = [];
  checkBanned(lines, out);
  checkName(lines, out);
  checkResulting(lines, out);
  checkTools(lines, opts.posting ?? null, out);
  checkLabels(lines, out);
  checkPlaceholders(lines, out);
  checkNumbers(lines, allowed, never, out, masterNumbers);
  checkCash(lines, out);
  checkEducation(lines, out);
  checkBulletLengths(lines, out);

  const dedup: Finding[] = [];
  const keys = new Set<string>();
  for (const f of out) {
    const k = `${f.level}|${f.rule}|${f.line}`;
    if ((f.rule === "nickname" || f.rule === "resulting-in") && keys.has(k)) continue;
    keys.add(k);
    dedup.push(f);
  }
  const fails = dedup.filter((f) => f.level === "FAIL");
  const warns = dedup.filter((f) => f.level === "WARN");
  const status = fails.length || (opts.strict && warns.length) ? "FAIL" : "PASS";
  return { status, fails, warns, findings: dedup };
}
