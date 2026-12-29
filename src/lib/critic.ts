/** Port of uploads/critic.py. Deterministic ATS and fact auditor. */

import * as lint from "./lint";

export const EXTRA_BANNED = ["dynamic professional", "proven track record", "cross-functional synergy"];

export const PENALTIES: Record<string, number> = {
  factual_integrity: 20,
  anti_slop_compliance: 15,
  keyword_alignment: 10,
  bullet_structure: 10,
  ats_format: 25,
};

const STATE_CODES = new Set(
  `AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV
NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC`.split(/\s+/),
);
const COMMON_ACRONYMS = new Set(["US", "USA", "UK", "AM", "PM", "EEO", "OK"]);

const MONTH =
  "(?:January|February|March|April|May|June|July|August|September|October|November|December|" +
  "Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sept|Sep|Oct|Nov|Dec)\\.?";
const DATE_POINT = `(?:${MONTH}\\s+(?:19|20)\\d{2}|\\d{1,2}/(?:19|20)\\d{2}|(?:19|20)\\d{2})`;
const DATE_END = `(?:${DATE_POINT}|Present|Current|Now)`;
const DATE_RANGE = new RegExp(`(?<!\\w)${DATE_POINT}\\s*(?:-|–|—|−|\\bto\\b)\\s*${DATE_END}(?!\\w)`, "gi");

const MONTH_NUM: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

const NEEDS_DATA = /\[NEEDS_DATA\b[^\]]*\]/gi;
const PLACEHOLDER = /\[(?:NEEDS_DATA|PENDING NUMBER|PENDING|BLANK|TODO|TBD|confirm)\b[^\]]*\]/gi;

const STOPWORDS = new Set(`
a an the and or but nor so yet as at by for from in into of off on onto out over to up
with within without about above after again against all almost also although always among
any around be been before being below between both can could did do does doing done down
during each either else enough etc even ever every few further had has have having he her
here hers herself him himself his how i if is it its itself just let like may me might
more most much must my myself neither no not now our ours ourselves per same she should
since some such than that the their theirs them themselves then there these they this
those though through throughout thus too under until us very via was we were what when
where whether which while who whom whose why will would you your yours yourself yourselves
other others another own only really quite rather including include includes included
across along beyond based according able ability abilities
experience experiences experienced knowledge skill skills required requirements requirement
qualification qualifications preferred minimum responsibilities responsibility
work working works worked job jobs role roles position positions team teams company
companies employer employee employees candidate candidates people person
year years month months week weeks weekly daily day days time times hour hours
strong excellent good great high highly new well various multiple several
use using used help helps helping ensure ensures ensuring provide provides providing
perform performs performing maintain maintains maintaining make makes making
build builds building built create creates creating develop develops developing
manage manages managing support supports supporting drive driving
need needs needed want wants looking am get gets give take takes taking keep keeping
first second last next one two three four five six seven eight nine ten plus
full full-time part-time temporary seasonal remote hybrid
benefits benefit pay salary compensation insurance
equal opportunity opportunities
engage engaging generate generates generating verify verifies prepare prepares preparing
post posts posting answer answers answering handle handles handling execute executes
follow follows complete completes completing communicate communicates
serve serves serving assist assists assisting explain explaining attempt attempting
close closing check checks checking review reviews reviewing
design designs designing deliver delivers delivering define defines defining
set sets setting track tracks tracking measure measures measuring
connect connects connecting raise raises raising stay stays
evaluate evaluates evaluating simplify simplifies remove removes removing
monitor monitors monitoring partner partners partnering prioritize
document documents documenting map maps mapping decide
own owns owning ship ships shipping
lead leads leading find finds write writes writing run runs running
understand understanding demonstrate demonstrated demonstrating
bring brings bringing adapt adapts
know knows known familiar familiarity proficiency proficient responsible
accurate accurately important additional applicable necessary assigned final timely
courteous motivated outgoing genuine quick quickly safely current clear concise advanced
similar least many less several whole entire show shows shown listed adds add
work works working see look looking become becomes
is are be been being it's we're you'll you're they're that's what's don't
`.trim().split(/\s+/));

const GENERIC = new Set(`
information things thing way ways area areas type types kind kinds
level levels step steps result results impact success environment environments
`.trim().split(/\s+/));

export type CriticResult = {
  approved: boolean;
  scores: Record<string, number>;
  actionable_feedback: string[];
};

function norm(s: string): string {
  return s.replace(/’/g, "'").replace(/‘/g, "'").replace(/\s+/g, " ").trim().toLowerCase();
}

function singular(w: string): string {
  w = w.toLowerCase();
  if (w.length <= 3 || !/^[a-z]+$/.test(w)) return w;
  if (["sales", "news", "analytics", "operations", "premises", "series", "tips"].includes(w)) return w;
  if (w.endsWith("ies") && w.length > 4) return w.slice(0, -3) + "y";
  if (/(sses|ches|shes|xes|zes)$/.test(w)) return w.slice(0, -2);
  if (/(ss|us|is)$/.test(w)) return w;
  if (w.endsWith("s")) return w.slice(0, -1);
  return w;
}

function cleanMd(s: string): string {
  return s.replace(/[*`]+/g, "").trim().replace(/^_+|_+$/g, "").trim();
}

function sectionName(line: string): string | null {
  const m = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
  if (!m) return null;
  if (m[1].length <= 2) return cleanMd(m[2]).replace(/:$/, "").toLowerCase();
  return null;
}

function isExperience(section: string | null): boolean {
  if (!section) return false;
  return /^(?:(?:professional|work|relevant|earlier|additional)\s+)?experience\b/.test(section)
    || /^(?:employment|work history)\b/.test(section);
}

function normalizeDate(s: string): string {
  s = norm(s);
  s = s.replace(/\s*(?:-|–|—|−|\bto\b)\s*/g, " - ");
  s = s.replace(new RegExp(`\\b(${MONTH})\\s+((?:19|20)\\d{2})\\b`, "gi"), (_, mon: string, year: string) => {
    return `${MONTH_NUM[mon.toLowerCase().slice(0, 3)]}/${year}`;
  });
  s = s.replace(/\b0?(\d{1,2})\/((?:19|20)\d{2})\b/g, (_, m: string, y: string) => `${Number(m)}/${y}`);
  return s;
}

function companyName(field: string): string {
  let s = cleanMd(field);
  s = s.replace(/\s*\((?:freelance|contract|part[- ]time|full[- ]time|remote|self[- ]employed)\)\s*/gi, " ");
  const parts = s.split(",").map((p) => p.trim());
  let name = parts[0];
  if (parts.length > 1 && /^(?:inc\.?|llc|ltd\.?|corp\.?|co\.?)$/i.test(parts[1])) {
    name += ", " + parts[1];
  }
  return name.trim();
}

function parseJob(line: string): string | null {
  const s = line.trim();
  if (!s || /^[-*•+]\s+/.test(s)) return null;
  const heading = s.match(/^#{3,6}\s+(.+)$/);
  const bold = s.startsWith("**");
  if (!(heading || bold)) {
    DATE_RANGE.lastIndex = 0;
    if (!(DATE_RANGE.test(s) && (s.includes("|") || s.includes(" · ")))) return null;
  }
  const body = heading ? heading[1] : s;
  let parts: string[];
  if (body.includes("|")) parts = body.split("|").map((p) => p.trim()).filter(Boolean);
  else if (body.includes(" · ")) parts = body.split(" · ").map((p) => p.trim()).filter(Boolean);
  else parts = [body];

  const isDateField = (p: string) => {
    const c = cleanMd(p);
    DATE_RANGE.lastIndex = 0;
    const dateOnly = new RegExp(`^${DATE_POINT}\\s*(?:-|–|—|−|\\bto\\b)\\s*${DATE_END}$`, "i");
    PLACEHOLDER.lastIndex = 0;
    return dateOnly.test(c) || new RegExp(`^${PLACEHOLDER.source}$`, "i").test(c);
  };

  if (parts.length >= 3) return companyName(parts[1]);
  if (parts.length === 2) {
    if (isDateField(parts[1])) return companyName(parts[0]);
    return companyName(parts[1]);
  }
  if (heading) return companyName(body);
  return "";
}

type ExpLine = { i: number; line: string; company: string; header: boolean; bullet: number };

function experienceLines(lines: string[]): ExpLine[] {
  const out: ExpLine[] = [];
  let section: string | null = null;
  let company = "";
  let bullet = 0;
  lines.forEach((line, idx) => {
    const i = idx + 1;
    const sec = sectionName(line);
    if (sec !== null) {
      section = sec;
      company = "";
      bullet = 0;
      return;
    }
    if (!isExperience(section)) return;
    const job = parseJob(line);
    if (job !== null) {
      company = job;
      bullet = 0;
      out.push({ i, line, company, header: true, bullet: 0 });
    } else if (/^\s*[-*•]\s+/.test(line)) {
      bullet += 1;
      out.push({ i, line, company, header: false, bullet });
    } else {
      out.push({ i, line, company, header: false, bullet: 0 });
    }
  });
  return out;
}

function containsPhrase(haystack: string, phrase: string): boolean {
  phrase = norm(phrase);
  if (!phrase) return false;
  return new RegExp("(?<!\\w)" + lint.escapeRegExp(phrase) + "(?!\\w)").test(norm(haystack));
}

const TOKEN = /[A-Za-z][A-Za-z0-9]*(?:[-'][A-Za-z0-9]+)*/g;

const REQ_HEAD =
  /\b(requirements?|qualifications?|what you(?:'ll| will)? need|what we(?:'re| are) looking for|must[- ]haves?|required skills|who you are|what you bring|you have|skills required)\b/i;
const OTHER_HEAD =
  /\b(responsibilities|duties|what you(?:'ll| will) do|a day in the life|about (?:us|the company|the role)|job description|nice to haves?|nonessential|benefits|compensation|rewards)\b/i;
const SKIP_HEAD =
  /^(?:(?:our|total|employee)\s+)*(?:benefits|compensation|rewards|pay|salary|perks|equal (?:employment )?opportunity|eeo|total rewards.*|approach to hybrid working)\b/i;
const METADATA =
  /^(?:-\s*)?(?:indeed\b|linkedin\b|ziprecruiter\b|jobtarget\b|employer careers|live status\b|first published\b|posted(?: date)?\b|closing date\b|apply route\b|form fields\b|source text\b|text below\b|checked live\b|oracle (?:title|posted|posting|schedule|search)\b|town pump requisition\b|pay\s*:|expected hours\s*:|work location\s*:|named systems\/tools listed\s*:|zone [a-z]\b|\$\d)/i;

function postingSegments(posting: string): Array<[string, boolean]> {
  const result: Array<[string, boolean]> = [];
  let mode: "normal" | "required" | "skip" = "normal";
  let titleSeen = false;
  for (const original of posting.replace(/’/g, "'").split(/\r?\n/)) {
    let s = original.trim();
    if (!s) continue;
    if (!titleSeen) {
      titleSeen = true;
      result.push([s, false]);
      continue;
    }
    if (/^top \d+ things the employer wants\s*:/i.test(s)) break;
    if (/https?:\/\//.test(s)) {
      s = s.replace(/https?:\/\/\S+/g, " ").trim();
      if (!s || /\b(?:returned|http|greenhouse api|indeed|linkedin|ziprecruiter|jobtarget)\b/i.test(s)) continue;
    }
    if (METADATA.test(s)) continue;
    if (/\brequisition\b/i.test(s) && s.length < 180) continue;
    if (/\b[A-Z]{2}\s+\d{5}\b/.test(s)) continue;

    const bulleted = /^[-*•]\s+/.test(s);
    let plain = s.replace(/^(?:#{1,6}\s*|[-*•]\s+|\d+[.)]\s+)/, "");
    plain = cleanMd(plain).replace(/^-+|-+$/g, "").trim();
    if (!plain) continue;

    if (/equal (?:employment )?opportunity|reasonable accommodations?|regardless of race|lie detector test/i.test(plain)) continue;
    if (/\boffers?\b.*\bbenefits\b|\btotal rewards\b|\bbase salary\b|\bstarting salary\b/i.test(plain)) continue;

    const short = plain.split(/\s+/).length <= 10 && !/[.!?]$/.test(plain);
    const headingLike = short && (s.startsWith("#") || plain.endsWith(":") || !bulleted);

    if (headingLike) {
      if (SKIP_HEAD.test(plain)) {
        mode = "skip";
        continue;
      }
      if (/nice to have|nonessential/i.test(plain)) {
        mode = "normal";
        continue;
      }
      if (REQ_HEAD.test(plain)) {
        mode = "required";
        if (!plain.includes(":") || plain.endsWith(":")) continue;
      } else if (OTHER_HEAD.test(plain) || s.startsWith("#") || plain.endsWith(":")) {
        mode = "normal";
        if (plain.endsWith(":") || s.startsWith("#")) continue;
      } else if (mode === "skip" && plain.split(/\s+/).length <= 6) {
        mode = "normal";
      }
    }

    if (mode === "skip") continue;

    const inlineReq = /^(?:minimum |preferred |basic |required )?(?:requirements?|qualifications?|skills)\s*:/i.test(plain);
    if (inlineReq) plain = plain.split(":").slice(1).join(":").trim();
    result.push([plain, mode === "required" || inlineReq]);
  }
  return result;
}

function chunks(text: string): string[][] {
  text = text.replace(/’/g, "'");
  const out: string[][] = [];
  let current: string[] = [];
  let lastEnd = 0;
  TOKEN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN.exec(text))) {
    const between = text.slice(lastEnd, m.index);
    if (current.length && between.trim()) {
      out.push(current);
      current = [];
    }
    lastEnd = m.index + m[0].length;
    let w = m[0].toLowerCase();
    if (w.endsWith("'s")) w = w.slice(0, -2);
    if (STOPWORDS.has(w) || w.length < 2 || w.includes("'") || /\d/.test(w)) {
      if (current.length) {
        out.push(current);
        current = [];
      }
      continue;
    }
    current.push(singular(w));
  }
  if (current.length) out.push(current);
  return out;
}

function employerWords(posting: string): Set<string> {
  const lines = posting.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return new Set();
  const title = lines[0];
  const titleParts = title.split(/\s+[-–—|]\s+|\s+at\s+/, 2);
  const role = new Set([...titleParts[0].matchAll(TOKEN)].map((m) => singular(m[0])));
  const sources: string[] = [];
  if (titleParts.length > 1) sources.push(titleParts[1]);
  if (lines.length > 1 && lines[1].split(/\s+/).length <= 18 && !/[.!?]$/.test(lines[1])) {
    if (!METADATA.test(lines[1])) sources.push(lines[1].split(/\s+·\s+/)[0]);
  }
  const words = new Set<string>();
  for (const src of sources) {
    for (const m of src.matchAll(TOKEN)) {
      const k = singular(m[0]);
      if (!role.has(k) && !STOPWORDS.has(k)) words.add(k);
    }
  }
  return words;
}

export function extractKeywords(posting: string, limit = 5): string[] {
  const segments = postingSegments(posting);
  const freq = new Map<string, number>();
  const req = new Map<string, number>();
  const first = new Map<string, number>();
  const title = posting.split(/\r?\n/)[0] ?? "";
  const titleNorm = [...title.matchAll(TOKEN)].map((m) => singular(m[0])).join(" ");
  const excluded = employerWords(posting);

  const bump = (map: Map<string, number>, key: string, n = 1) => map.set(key, (map.get(key) ?? 0) + n);

  for (const [text, required] of segments) {
    for (const chunk of chunks(text)) {
      for (const n of [1, 2, 3]) {
        for (let k = 0; k <= chunk.length - n; k++) {
          const gram = chunk.slice(k, k + n);
          if (GENERIC.has(gram[0]) || GENERIC.has(gram[gram.length - 1])) continue;
          if (gram.some((w) => excluded.has(w))) continue;
          const key = gram.join("\t");
          bump(freq, key);
          if (required) bump(req, key);
          if (!first.has(key)) first.set(key, first.size);
        }
      }
    }
  }

  const scored: Array<[number, string[]]> = [];
  for (const [key, count] of freq) {
    const gram = key.split("\t");
    const n = gram.length;
    if (n > 1 && count < 2 && !(req.get(key) ?? 0)) continue;
    let score = count + 1.5 * (req.get(key) ?? 0);
    if (n === 2) score *= 1.35;
    else if (n === 3) score *= 1.45;
    if (containsPhrase(titleNorm, gram.join(" "))) score += 2;
    scored.push([score, gram]);
  }
  scored.sort((a, b) => b[0] - a[0] || b[1].length - a[1].length || (first.get(a[1].join("\t")) ?? 0) - (first.get(b[1].join("\t")) ?? 0));

  const chosen: string[][] = [];
  for (const [, gram] of scored) {
    let overlap = false;
    for (const c of chosen) {
      const shorter = gram.length <= c.length ? gram : c;
      const longer = gram.length <= c.length ? c : gram;
      for (let k = 0; k <= longer.length - shorter.length; k++) {
        if (longer.slice(k, k + shorter.length).join("\t") === shorter.join("\t")) {
          overlap = true;
          break;
        }
      }
      if (overlap) break;
    }
    if (!overlap) chosen.push(gram);
    if (chosen.length === limit) break;
  }
  return chosen.map((g) => g.join(" "));
}

export function countKeyword(text: string, keyword: string): number {
  const target = keyword.split(/\s+/);
  const words: string[] = [];
  const re = /[A-Za-z][A-Za-z0-9]*(?:[-'][A-Za-z0-9]+)*|[^\w\s]/g;
  const src = text.replace(/’/g, "'");
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let w = m[0].toLowerCase();
    if (w.endsWith("'s")) w = w.slice(0, -2);
    if (target.length === 1 && w.includes("-") && singular(w) !== target[0]) {
      const parts = w.split("-").map(singular);
      if (parts.includes(target[0])) {
        words.push(target[0]);
        continue;
      }
    }
    words.push(singular(w));
  }
  const n = target.length;
  let count = 0;
  let k = 0;
  while (k <= words.length - n) {
    if (words.slice(k, k + n).join("\t") === target.join("\t")) {
      count += 1;
      k += n;
    } else k += 1;
  }
  return count;
}

const ACRONYM = /(?<![A-Za-z0-9_&])([A-Z]{2,5})(s?)(?![A-Za-z0-9_&])/g;
const CONNECTORS = new Set(["of", "and", "the", "for", "to", "in", "on", "a", "an", "&", "as", "at"]);

function expansionBefore(text: string, start: number, end: number, acronym: string): boolean {
  const before = text.slice(0, start);
  const after = text.slice(end);
  if (!before.endsWith("(") || !after.startsWith(")")) return false;
  let prefix = before.slice(0, -1).replace(/\s+$/, "").replace(/[*_`]+$/, "");
  prefix = prefix.split(/[\n.!?;:|]/).pop() ?? "";
  const words = (prefix.match(/[A-Za-z]+|&/g) ?? []).slice(-(acronym.length + 4));

  const match = (idx: number, j: number, begin: number): boolean => {
    if (idx === words.length) return j === acronym.length;
    const w = words[idx].toLowerCase();
    if (j < acronym.length && w[0] === acronym[j].toLowerCase() && match(idx + 1, j + 1, begin)) return true;
    if (idx > begin && CONNECTORS.has(w)) return match(idx + 1, j, begin);
    return false;
  };

  return words.some((w, b) => !CONNECTORS.has(w.toLowerCase()) && match(b, 0, b));
}

function postingExpandsPos(posting: string): boolean {
  return /\bpoint[\s-]+of[\s-]+sale\b/i.test(posting);
}

function mask(s: string): string {
  return s.replace(/[^\n]/g, " ");
}

class Audit {
  scores: Record<string, number>;
  feedback: string[] = [];
  constructor() {
    this.scores = Object.fromEntries(Object.keys(PENALTIES).map((k) => [k, 100]));
  }
  add(category: string, prefix: string, message: string, penalize = true): void {
    const item = `${prefix}: ${message}`;
    if (this.feedback.includes(item)) return;
    this.feedback.push(item);
    if (penalize) this.scores[category] = Math.max(0, this.scores[category] - PENALTIES[category]);
  }
  result(): CriticResult {
    return { approved: this.feedback.length === 0, scores: this.scores, actionable_feedback: this.feedback };
  }
}

function wordPattern(w: string): RegExp {
  return new RegExp("(?<![\\w-])" + lint.escapeRegExp(w) + "(?![\\w-])", "i");
}

function toolPattern(t: string): RegExp {
  return new RegExp("(?<![\\w.])" + lint.escapeRegExp(t) + "(?!\\w)", "i");
}

export function audit(
  draft: string,
  posting: string,
  master: string,
  allowed: Set<string>,
  never: Set<string>,
): CriticResult {
  const a = new Audit();
  const text = lint.stripComments(draft);
  const masterText = lint.stripComments(master);
  const lines = text.split(/\r?\n/);
  const masterNumbers = lint.extractNumbersFromText(masterText);

  const numbers: lint.Finding[] = [];
  lint.checkNumbers(lines, allowed, never, numbers, masterNumbers);
  for (const f of numbers) {
    if (f.level === "FAIL") a.add("factual_integrity", "HALLUCINATION", `Line ${f.line}: number ${f.text}.`);
  }

  const masterJobs = new Map<string, Set<string>>();
  let current: string | null = null;
  for (const row of experienceLines(masterText.split(/\r?\n/))) {
    if (row.header) {
      current = norm(row.company);
      if (!masterJobs.has(current)) masterJobs.set(current, new Set());
    }
    DATE_RANGE.lastIndex = 0;
    for (const d of row.line.matchAll(DATE_RANGE)) {
      if (current !== null) masterJobs.get(current)?.add(normalizeDate(d[0]));
    }
  }
  DATE_RANGE.lastIndex = 0;
  const masterDates = new Set([...masterText.matchAll(DATE_RANGE)].map((d) => normalizeDate(d[0])));

  const draftExp = experienceLines(lines);
  for (const { i, line, company, header } of draftExp) {
    if (header) {
      PLACEHOLDER.lastIndex = 0;
      if (!company) {
        a.add("factual_integrity", "HALLUCINATION", `Line ${i}: could not read the company name in Experience; use **Title** | Company | dates.`);
      } else if (new RegExp(`^${PLACEHOLDER.source}$`, "i").test(company) || PLACEHOLDER.test(company)) {
        PLACEHOLDER.lastIndex = 0;
      } else if (!masterJobs.has(norm(company))) {
        if (masterJobs.size || !containsPhrase(masterText, company)) {
          a.add("factual_integrity", "HALLUCINATION", `Line ${i}: company "${company}" is not an employer in the master résumé.`);
        }
      }
    }
    DATE_RANGE.lastIndex = 0;
    for (const d of line.matchAll(DATE_RANGE)) {
      const value = normalizeDate(d[0]);
      const known = masterJobs.has(norm(company));
      const ok = known ? masterJobs.get(norm(company))!.has(value) : masterDates.has(value);
      if (!ok) {
        const where = company ? ` for ${company}` : "";
        a.add("factual_integrity", "HALLUCINATION", `Line ${i}: date range "${d[0]}"${where} does not match the master résumé.`);
      }
    }
  }

  const tools: lint.Finding[] = [];
  lint.checkTools(lines, posting, tools);
  for (const f of tools) a.add("factual_integrity", "HALLUCINATION", `Line ${f.line}: tool ${f.text}.`);

  lines.forEach((line, idx) => {
    const i = idx + 1;
    for (const tool of lint.TOOL_NAMES) {
      if (lint.TOOL_SKIP.has(tool) || !toolPattern(tool).test(line)) continue;
      const contained = lint.TOOL_NAMES.some(
        (t) => t !== tool && t.toLowerCase().includes(tool.toLowerCase()) && new RegExp(lint.escapeRegExp(t), "i").test(line),
      );
      if (contained) continue;
      if (!toolPattern(tool).test(masterText)) {
        a.add("factual_integrity", "HALLUCINATION", `Line ${i}: tool "${tool}" does not exist in the master résumé.`);
      }
    }
  });

  const banned: lint.Finding[] = [];
  lint.checkBanned(lines, banned);
  const byLine = new Map<number, string[]>();
  for (const f of banned) {
    if (f.level === "FAIL") {
      const list = byLine.get(f.line) ?? [];
      list.push(f.text.replace(/^"|"$/g, ""));
      byLine.set(f.line, list);
    }
  }
  lines.forEach((line, idx) => {
    const i = idx + 1;
    const low = line.toLowerCase();
    const found = [...(byLine.get(i) ?? [])];
    for (const w of EXTRA_BANNED) {
      if (wordPattern(w).test(low) && !found.includes(w)) found.push(w);
    }
    for (const w of found) {
      const longer = found.filter((o) => o !== w && wordPattern(w).test(o));
      if (longer.length) {
        let remainder = low;
        for (const o of longer) remainder = remainder.replaceAll(o, " ");
        if (!wordPattern(w).test(remainder)) continue;
      }
      a.add("anti_slop_compliance", "BANNED WORD", `Line ${i}: "${w}". Replace with plain wording.`);
    }
  });

  const names: lint.Finding[] = [];
  lint.checkName(lines, names);
  for (const f of names) a.add("ats_format", "FORMAT", `Line ${f.line}: ${f.text}.`);

  const keywords = extractKeywords(posting);
  if (!keywords.length) a.add("keyword_alignment", "KEYWORD", "No candidate keywords could be extracted from the posting.");
  PLACEHOLDER.lastIndex = 0;
  const keywordText = text.replace(PLACEHOLDER, " ");
  for (const kw of keywords) {
    const count = countKeyword(keywordText, kw);
    if (count < 2) {
      a.add("keyword_alignment", "KEYWORD", `Missing "${kw}": appears ${count} time(s); use it 2-3 times across Summary, Experience and Skills if the master supports it.`);
    } else if (count > 4) {
      a.add("keyword_alignment", "KEYWORD", `Stuffing "${kw}": appears ${count} times; reduce to 2-3.`);
    }
  }

  let acrText = text.replace(/https?:\/\/\S+|\S+@\S+\.\S+/g, (m) => mask(m));
  PLACEHOLDER.lastIndex = 0;
  acrText = acrText.replace(PLACEHOLDER, (m) => mask(m));
  const acrLines = acrText.split("\n");
  const standardHeads = new Set([
    "SUMMARY", "PROFILE", "SKILLS", "CORE SKILLS", "TECHNICAL SKILLS", "EXPERIENCE",
    "WORK EXPERIENCE", "PROFESSIONAL EXPERIENCE", "EARLIER EXPERIENCE", "EDUCATION",
    "PROJECTS", "TRAINING", "CERTIFICATIONS", "AWARDS", "SYSTEMS",
  ]);
  acrLines.forEach((line, k) => {
    const m = line.match(/^\s*#{1,6}\s+(.+?)\s*$/);
    if (m && standardHeads.has(m[1].replace(/:$/, ""))) acrLines[k] = mask(line);
  });
  acrText = acrLines.join("\n");

  const seen = new Set<string>();
  ACRONYM.lastIndex = 0;
  let am: RegExpExecArray | null;
  while ((am = ACRONYM.exec(acrText))) {
    const acr = am[1];
    if (seen.has(acr)) continue;
    seen.add(acr);
    if (STATE_CODES.has(acr) || COMMON_ACRONYMS.has(acr)) continue;
    if (acr === "POS" && !postingExpandsPos(posting)) continue;
    if (!expansionBefore(acrText, am.index, am.index + am[0].length, acr)) {
      const lineNo = acrText.slice(0, am.index).split("\n").length;
      a.add("keyword_alignment", "ACRONYM", `Line ${lineNo}: "${acr}" is not spelled out on first use; write Long Form (${acr}).`);
    }
  }

  const structure: lint.Finding[] = [];
  lint.checkResulting(lines, structure);
  const xyzLines = new Set(structure.filter((f) => f.rule === "xyz-metric").map((f) => f.line));
  const expBullets = new Map<number, [string, number]>();
  for (const row of draftExp) {
    if (!row.header && /^\s*-\s+/.test(row.line)) expBullets.set(row.i, [row.company, row.bullet]);
  }

  lines.forEach((line, idx) => {
    const i = idx + 1;
    if (expBullets.has(i)) {
      const [company, n] = expBullets.get(i)!;
      const where = `Bullet ${n} under ${company || "Experience"}`;
      NEEDS_DATA.lastIndex = 0;
      const needs = [...line.matchAll(NEEDS_DATA)].map((m) => m[0]);
      const body = line.trim().slice(2);
      if (needs.length) {
        for (const marker of needs) {
          a.add("bullet_structure", "NEEDS_DATA", `${where} (line ${i}) has ${marker}; ask Jah to fill it.`, false);
        }
      } else if (xyzLines.has(i) || !/\d/.test(body)) {
        a.add("bullet_structure", "MISSING METRIC", `${where} (line ${i}) has no number; add a confirmed metric or [NEEDS_DATA: what metric?].`);
      }
    } else {
      NEEDS_DATA.lastIndex = 0;
      for (const m of line.matchAll(NEEDS_DATA)) {
        a.add("bullet_structure", "NEEDS_DATA", `Line ${i} has ${m[0]}; ask Jah to fill it.`, false);
      }
    }
    PLACEHOLDER.lastIndex = 0;
    for (const m of line.matchAll(PLACEHOLDER)) {
      NEEDS_DATA.lastIndex = 0;
      if (!new RegExp(`^${NEEDS_DATA.source}$`, "i").test(m[0])) {
        a.add("bullet_structure", "NEEDS_DATA", `Line ${i} has unfilled marker ${m[0]}; resolve it before approval.`, false);
      }
    }
  });

  for (const f of structure) {
    if (f.rule === "resulting-in") a.add("bullet_structure", "BULLET", `Line ${f.line}: ${f.text}.`);
  }

  const other: lint.Finding[] = [];
  lint.checkLabels(lines, other);
  lint.checkBulletLengths(lines, other);
  for (const f of other) {
    if (f.level === "FAIL") {
      if (f.rule === "posting-label") a.add("ats_format", "FORMAT", `Line ${f.line}: ${f.text}.`);
      else a.add("bullet_structure", "BULLET", `Line ${f.line}: ${f.text}.`);
    }
  }

  if (!text.trim()) a.add("ats_format", "FORMAT", "Draft is empty.");
  else if (!lines.some((l) => isExperience(sectionName(l)))) {
    a.add("ats_format", "FORMAT", "No Experience section found; use a ## Experience heading.");
  }

  const columnMarker =
    /(?:\[\s*\/?\s*(?:columns?|col|column[ -]break|next[ -]column)\s*\]|<!--\s*\/?\s*(?:columns?|col|column[ -]break|next[ -]column)\b.*?-->|^\s*:::+.*$|\\begin\{(?:multicols|tabular|minipage)\}|\b(?:column-count|columns)\s*:\s*\d+|\|\|\|)/i;
  const columns: number[] = [];
  const draftLines = draft.split(/\r?\n/);
  draftLines.forEach((line, idx) => {
    const i = idx + 1;
    const s = line.trim();
    if (/\|\s*:?-{2,}:?\s*(?:\||$)/.test(s) || /^\s*:?-{2,}:?\s*\|/.test(s)) {
      a.add("ats_format", "FORMAT", `Line ${i}: Markdown table; use a single-column list.`);
    } else if (s.startsWith("|") && s.endsWith("|") && (s.match(/\|/g) ?? []).length >= 2) {
      a.add("ats_format", "FORMAT", `Line ${i}: Markdown table row; use a single-column list.`);
    }
    if (/!\[[^\]]*\](?:\([^)]*\)|\[[^\]]*\])/.test(line) || /^\s*!\[[^\]]*\]\s*$/.test(line)) {
      a.add("ats_format", "FORMAT", `Line ${i}: image; remove graphics.`);
    }
    if (columnMarker.test(line)) columns.push(i);
  });

  const html = /<!--[\s\S]*?-->|<\/?[A-Za-z][A-Za-z0-9-]*(?:\s+[^<>]*?)?\s*\/?>/g;
  for (const m of draft.matchAll(html)) {
    const lineNo = draft.slice(0, m.index).split("\n").length;
    a.add("ats_format", "FORMAT", `Line ${lineNo}: HTML ${JSON.stringify(m[0].slice(0, 60))}; use plain Markdown.`);
  }

  if (columns.length > 1) {
    const where = [...new Set(columns)].sort((x, y) => x - y).join(", ");
    a.add("ats_format", "FORMAT", `Multiple column markers on lines ${where}; use one column.`);
  } else if (columns.length === 1) {
    const line = draftLines[columns[0] - 1];
    if (/columns|multicols|tabular|column-count/i.test(line)) {
      a.add("ats_format", "FORMAT", `Line ${columns[0]}: multi-column layout marker; use one column.`);
    }
  }

  return a.result();
}

export function runCritic(draft: string, posting: string, master: string, numbersMarkdown: string): CriticResult {
  const { allowed, never } = lint.loadNumbers(numbersMarkdown);
  return audit(draft, posting, master, allowed, never);
}
