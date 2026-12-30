import { diffLines, hunksFromDiff, type ChangeHunk } from "./diff";

export type PullHunk = {
  id: string;
  kind: "added" | "removed" | "changed";
  roleOld: string;
  roleNew: string;
  jobLine: string;
  conflict: boolean;
  alreadyApplied: boolean;
  accepted: boolean;
};

function linesOf(text: string): string[] {
  return text.replace(/\r\n/g, "\n").split("\n");
}

function countLines(lines: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const line of lines) counts.set(line, (counts.get(line) ?? 0) + 1);
  return counts;
}

function takeCount(counts: Map<string, number>, line: string): boolean {
  const n = counts.get(line) ?? 0;
  if (n <= 0) return false;
  counts.set(line, n - 1);
  return true;
}

function replacementFor(jobLines: string[], roleOldLines: string[], missing: string): string {
  const oldIndex = roleOldLines.findIndex((line) => line === missing);
  if (oldIndex >= 0) {
    const before = roleOldLines[oldIndex - 1];
    const after = roleOldLines[oldIndex + 1];
    if (before) {
      const jobIndex = jobLines.findIndex((line) => line === before);
      const candidate = jobIndex >= 0 ? jobLines[jobIndex + 1] : undefined;
      if (candidate && candidate !== after && !roleOldLines.includes(candidate)) return candidate;
    }
  }
  return "";
}

export function overlappingRoleHunks(jobBefore: string, jobAfter: string, roleContent: string): ChangeHunk[] {
  const roleLines = new Set(linesOf(roleContent));
  return hunksFromDiff(diffLines(jobBefore, jobAfter)).filter((hunk) => {
    if (hunk.kind === "added") return false;
    return Boolean(hunk.before) && roleLines.has(hunk.before) && hunk.before !== hunk.after;
  });
}

export function threeWayPull(roleOld: string, roleNew: string, job: string): PullHunk[] {
  const roleHunks = hunksFromDiff(diffLines(roleOld, roleNew));
  const jobLines = linesOf(job);
  const roleOldLines = linesOf(roleOld);
  const jobCounts = countLines(jobLines);
  const pulls: PullHunk[] = [];

  roleHunks.forEach((hunk, index) => {
    if (hunk.kind === "changed") {
      const jobHasNew = (jobCounts.get(hunk.after) ?? 0) > 0;
      const jobHasOld = takeCount(jobCounts, hunk.before);
      if (jobHasNew && !jobHasOld) {
        pulls.push({
          id: `p${index}`,
          kind: "changed",
          roleOld: hunk.before,
          roleNew: hunk.after,
          jobLine: hunk.after,
          conflict: false,
          alreadyApplied: true,
          accepted: false,
        });
        return;
      }
      if (jobHasOld) {
        pulls.push({
          id: `p${index}`,
          kind: "changed",
          roleOld: hunk.before,
          roleNew: hunk.after,
          jobLine: hunk.before,
          conflict: false,
          alreadyApplied: false,
          accepted: true,
        });
        return;
      }
      pulls.push({
        id: `p${index}`,
        kind: "changed",
        roleOld: hunk.before,
        roleNew: hunk.after,
        jobLine: replacementFor(jobLines, roleOldLines, hunk.before),
        conflict: true,
        alreadyApplied: false,
        accepted: false,
      });
      return;
    }

    if (hunk.kind === "added") {
      const already = takeCount(jobCounts, hunk.after);
      pulls.push({
        id: `p${index}`,
        kind: "added",
        roleOld: "",
        roleNew: hunk.after,
        jobLine: already ? hunk.after : "",
        conflict: false,
        alreadyApplied: already,
        accepted: !already,
      });
      return;
    }

    const jobHasOld = takeCount(jobCounts, hunk.before);
    pulls.push({
      id: `p${index}`,
      kind: "removed",
      roleOld: hunk.before,
      roleNew: "",
      jobLine: jobHasOld ? hunk.before : "",
      conflict: !jobHasOld && hunk.before !== "",
      alreadyApplied: !jobHasOld,
      accepted: jobHasOld,
    });
  });

  return pulls.filter((hunk) => !hunk.alreadyApplied);
}

function replaceFirst(lines: string[], from: string, to: string | null): boolean {
  const index = lines.findIndex((line) => line === from);
  if (index === -1) return false;
  if (to == null) lines.splice(index, 1);
  else lines[index] = to;
  return true;
}

export function applyHunksToRole(roleContent: string, hunks: ChangeHunk[]): string {
  const lines = linesOf(roleContent);
  for (const hunk of hunks) {
    if (hunk.accepted === false) continue;
    if (hunk.kind === "changed") {
      if (!replaceFirst(lines, hunk.before, hunk.after)) lines.push(hunk.after);
      continue;
    }
    if (hunk.kind === "removed") {
      replaceFirst(lines, hunk.before, null);
      continue;
    }
    if (hunk.after && !lines.includes(hunk.after)) lines.push(hunk.after);
  }
  return lines.join("\n");
}

export function applyPullHunks(job: string, hunks: PullHunk[]): string {
  const lines = linesOf(job);
  for (const hunk of hunks) {
    if (!hunk.accepted) continue;
    if (hunk.kind === "changed") {
      if (hunk.conflict) {
        if (hunk.jobLine && replaceFirst(lines, hunk.jobLine, hunk.roleNew)) continue;
        if (replaceFirst(lines, hunk.roleOld, hunk.roleNew)) continue;
        if (hunk.roleNew && !lines.includes(hunk.roleNew)) lines.push(hunk.roleNew);
        continue;
      }
      replaceFirst(lines, hunk.roleOld, hunk.roleNew);
      continue;
    }
    if (hunk.kind === "removed") {
      replaceFirst(lines, hunk.roleOld, null);
      continue;
    }
    if (!lines.includes(hunk.roleNew)) lines.push(hunk.roleNew);
  }
  return lines.join("\n");
}

export function isPullOpen(stage: string): boolean {
  return stage === "saved" || stage === "packet_ready";
}

export function isSentLocked(stage: string): boolean {
  return stage === "applied" || stage === "interview" || stage === "offer" || stage === "closed";
}
