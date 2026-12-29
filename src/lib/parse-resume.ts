export type ResumeJob = {
  title: string;
  companyLine: string;
  company: string;
  dates: string;
  header: string;
  note: string;
  bullets: string[];
};

export type ParsedResume = {
  name: string;
  contact: string;
  summary: string;
  skills: string[];
  jobs: ResumeJob[];
  education: string[];
  training: string[];
  projects: string[];
  other: Record<string, string[]>;
};

function companyFromLine(companyLine: string): string {
  return companyLine.split(",")[0]?.trim() ?? companyLine.trim();
}

export function parseResume(markdown: string): ParsedResume {
  const text = markdown.replace(/<!--[\s\S]*?-->/g, "").replace(/\r\n/g, "\n");
  const lines = text.split("\n");
  const parsed: ParsedResume = {
    name: "",
    contact: "",
    summary: "",
    skills: [],
    jobs: [],
    education: [],
    training: [],
    projects: [],
    other: {},
  };

  let section = "head";
  let job: ResumeJob | null = null;
  const summaryParts: string[] = [];

  const flushJob = () => {
    if (job) parsed.jobs.push(job);
    job = null;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith("# ") && !parsed.name) {
      parsed.name = trimmed.slice(2).trim();
      continue;
    }
    if (section === "head" && !trimmed.startsWith("#")) {
      parsed.contact = trimmed;
      continue;
    }
    if (trimmed.startsWith("## ")) {
      flushJob();
      section = trimmed.slice(3).trim().toLowerCase();
      continue;
    }

    if (section === "experience" || section === "earlier experience") {
      if (trimmed.startsWith("**")) {
        flushJob();
        const parts = trimmed.split("|").map((p) => p.trim());
        const title = (parts[0] ?? "").replace(/\*\*/g, "").trim();
        const companyLine = parts[1] ?? "";
        const dates = parts[2] ?? "";
        job = {
          title,
          companyLine,
          company: companyFromLine(companyLine),
          dates,
          header: trimmed,
          note: "",
          bullets: [],
        };
        continue;
      }
      if (job && /^_.*_$/.test(trimmed)) {
        job.note = trimmed.replace(/^_|_$/g, "");
        continue;
      }
      if (job && /^[-*•]\s+/.test(trimmed)) {
        job.bullets.push(trimmed.replace(/^[-*•]\s+/, ""));
        continue;
      }
      continue;
    }

    if (section === "summary" || section === "profile") {
      summaryParts.push(trimmed);
      continue;
    }
    if (section === "skills" || section === "core skills") {
      parsed.skills.push(trimmed.replace(/^[-*•]\s+/, ""));
      continue;
    }
    if (section === "education") {
      parsed.education.push(trimmed.replace(/^[-*•]\s+/, ""));
      continue;
    }
    if (section === "training" || section === "certifications") {
      parsed.training.push(trimmed.replace(/^[-*•]\s+/, ""));
      continue;
    }
    if (section === "projects") {
      parsed.projects.push(trimmed.replace(/^[-*•]\s+/, ""));
      continue;
    }
    if (!parsed.other[section]) parsed.other[section] = [];
    parsed.other[section].push(trimmed);
  }
  flushJob();
  parsed.summary = summaryParts.join(" ");
  return parsed;
}

export function renderResume(parsed: ParsedResume): string {
  const out: string[] = [];
  out.push(`# ${parsed.name || "Jachiike Madubuko"}`);
  out.push(parsed.contact || "Bozeman, MT · [phone] · [email]");
  out.push("");
  if (parsed.summary) {
    out.push("## Summary");
    out.push(parsed.summary);
    out.push("");
  }
  if (parsed.skills.length) {
    out.push("## Skills");
    for (const skill of parsed.skills) out.push(skill.startsWith("- ") ? skill : skill);
    out.push("");
  }
  out.push("## Experience");
  out.push("");
  for (const job of parsed.jobs) {
    out.push(`**${job.title}** | ${job.companyLine} | ${job.dates}`);
    if (job.note) out.push(`_${job.note}_`);
    for (const bullet of job.bullets) out.push(`- ${bullet}`);
    out.push("");
  }
  if (parsed.projects.length) {
    out.push("## Projects");
    for (const p of parsed.projects) out.push(p.startsWith("- ") ? p : `- ${p}`);
    out.push("");
  }
  if (parsed.education.length) {
    out.push("## Education");
    for (const e of parsed.education) out.push(e);
    out.push("");
  }
  if (parsed.training.length) {
    out.push("## Training");
    for (const t of parsed.training) out.push(`- ${t.replace(/^[-*•]\s+/, "")}`);
    out.push("");
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim() + "\n";
}

export function isBlankJob(job: ResumeJob): boolean {
  if (/\[BLANK/i.test(job.title) || /\[BLANK/i.test(job.dates) || /\[BLANK/i.test(job.companyLine)) return true;
  if (job.bullets.length === 1 && /\[BLANK/i.test(job.bullets[0])) return true;
  return false;
}
