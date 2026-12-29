import { CONFIRMED_NUMBERS } from "../data/seed-content";
import { BANNED, extractNumbersFromText, loadNumbers, NUM_RE, normNumber, TOOL_NAMES, TOOL_SKIP } from "./lint";
import { parseResume } from "./parse-resume";

const GENERIC_TOOL: Record<string, string> = {
  "Oracle Simphony": "POS",
  Simphony: "POS",
  Airtable: "the reporting system",
  Sysco: "the food vendor",
  Reeco: "ordering software",
  "Bubble.io": "a no-code app builder",
  Bubble: "a no-code app builder",
  Salesforce: "CRM",
  PostgreSQL: "a relational database",
  Postgres: "a relational database",
  Excel: "spreadsheets",
  "Microsoft Excel": "spreadsheets",
  "Microsoft Office": "office software",
  Delphi: "a hotel sales CRM",
};

export function forceIdentity(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  if (!lines.length) return "# Jachiike Madubuko\nBozeman, MT · [phone] · [email]\n";
  if (lines[0].startsWith("# ")) lines[0] = "# Jachiike Madubuko";
  else lines.unshift("# Jachiike Madubuko");
  if (lines.length < 2 || lines[1].startsWith("#") || lines[1].startsWith("##")) {
    lines.splice(1, 0, "Bozeman, MT · [phone] · [email]");
  } else {
    lines[1] = "Bozeman, MT · [phone] · [email]";
  }
  return lines
    .filter((line) => !/^\d+\s+[A-Za-z].*\b[A-Z]{2}\s+\d{5}\b/.test(line.trim()))
    .join("\n");
}

export function restoreMasterTitles(draft: string, master: string): string {
  const masterJobs = parseResume(master).jobs;
  const byCompany = new Map(masterJobs.map((j) => [j.company.toLowerCase(), j]));
  return draft
    .split("\n")
    .map((line) => {
      if (!line.trim().startsWith("**") || !line.includes("|")) return line;
      const parts = line.split("|").map((p) => p.trim());
      const companyLine = parts[1] ?? "";
      const company = companyLine.split(",")[0]?.trim().toLowerCase() ?? "";
      const masterJob = byCompany.get(company);
      if (!masterJob) return line;
      return `**${masterJob.title}** | ${masterJob.companyLine} | ${masterJob.dates}`;
    })
    .join("\n");
}

export function stripBannedWords(markdown: string): string {
  let out = markdown;
  for (const word of [...BANNED].sort((a, b) => b.length - a.length)) {
    const re = new RegExp("(?<![\\w-])" + word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w-])", "gi");
    out = out.replace(re, "");
  }
  return out.replace(/[ ]{2,}/g, " ");
}

export function genericizeTools(markdown: string, posting: string): string {
  const post = posting.toLowerCase();
  let out = markdown;
  const names = [...TOOL_NAMES].sort((a, b) => b.length - a.length);
  for (const tool of names) {
    if (TOOL_SKIP.has(tool)) continue;
    if (post.includes(tool.toLowerCase())) continue;
    const replacement = GENERIC_TOOL[tool] ?? tool.split(" ")[0];
    const re = new RegExp("(?<![\\w.])" + tool.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\w])", "gi");
    out = out.replace(re, replacement);
  }
  return out;
}

export function replaceUnknownNumbers(markdown: string, master: string, confirmed = CONFIRMED_NUMBERS): string {
  const { allowed, never } = loadNumbers(confirmed);
  const masterNumbers = extractNumbersFromText(master);
  return markdown
    .split("\n")
    .map((line) => {
      if (/^\s*#/.test(line) || /\b(19|20)\d{2}\b/.test(line) && /\|/.test(line)) return line;
      return line.replace(NUM_RE, (raw) => {
        const tok = normNumber(raw.replace(/ /g, ""));
        const bare = tok.replace(/^\$/, "").replace(/[%+k]$/g, "");
        if (/^(19|20)\d{2}$/.test(bare) && !tok.startsWith("$") && !tok.includes("%")) return raw;
        if (never.has(tok) || never.has(bare) || (!allowed.has(tok) && !masterNumbers.has(tok))) {
          return `[NEEDS_DATA: confirm ${raw.trim()}]`;
        }
        return raw;
      });
    })
    .join("\n");
}

export function sanitizeDraft(draft: string, master: string, posting: string, confirmed = CONFIRMED_NUMBERS): string {
  let out = draft.replace(/\r\n/g, "\n");
  out = forceIdentity(out);
  out = restoreMasterTitles(out, master);
  out = genericizeTools(out, posting);
  out = stripBannedWords(out);
  out = replaceUnknownNumbers(out, master, confirmed);
  out = out.replace(/\bJah\b/g, "Jachiike Madubuko");
  out = out
    .split("\n")
    .filter((line) => !/\[BLANK\b/i.test(line))
    .join("\n");
  if (!out.endsWith("\n")) out += "\n";
  return out;
}
