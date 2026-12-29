export type DiffKind = "equal" | "add" | "del" | "change";

export type DiffLine = {
  kind: DiffKind;
  before: string;
  after: string;
};

export type ChangeHunk = {
  id: string;
  kind: "added" | "removed" | "changed";
  before: string;
  after: string;
  reason: string;
  accepted: boolean;
};

function lcsTable(a: string[], b: string[]): number[][] {
  const dp = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  return dp;
}

export function diffLines(beforeText: string, afterText: string): DiffLine[] {
  const a = beforeText.replace(/\r\n/g, "\n").split("\n");
  const b = afterText.replace(/\r\n/g, "\n").split("\n");
  const dp = lcsTable(a, b);
  const raw: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      raw.push({ kind: "equal", before: a[i], after: b[j] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      raw.push({ kind: "del", before: a[i], after: "" });
      i += 1;
    } else {
      raw.push({ kind: "add", before: "", after: b[j] });
      j += 1;
    }
  }
  while (i < a.length) {
    raw.push({ kind: "del", before: a[i], after: "" });
    i += 1;
  }
  while (j < b.length) {
    raw.push({ kind: "add", before: "", after: b[j] });
    j += 1;
  }

  const merged: DiffLine[] = [];
  for (let k = 0; k < raw.length; k++) {
    const cur = raw[k];
    const next = raw[k + 1];
    if (cur.kind === "del" && next?.kind === "add") {
      merged.push({ kind: "change", before: cur.before, after: next.after });
      k += 1;
    } else {
      merged.push(cur);
    }
  }
  return merged;
}

export function hunksFromDiff(diff: DiffLine[], reasons: Record<string, string> = {}): ChangeHunk[] {
  const hunks: ChangeHunk[] = [];
  diff.forEach((line, idx) => {
    if (line.kind === "equal") return;
    const kind = line.kind === "add" ? "added" : line.kind === "del" ? "removed" : "changed";
    const key = `${line.before}=>${line.after}`;
    hunks.push({
      id: `h${idx}`,
      kind,
      before: line.before,
      after: line.after,
      reason: reasons[key] ?? defaultReason(line),
      accepted: true,
    });
  });
  return hunks;
}

function defaultReason(line: DiffLine): string {
  if (line.kind === "del") return "Dropped from this branch so the page stays focused on the posting.";
  if (line.kind === "add") return "Added from the master because the posting asks for this work.";
  if (/NEEDS_DATA/.test(line.after)) return "XYZ rewrite; missing confirmed metric left as [NEEDS_DATA].";
  if (/as measured by/i.test(line.after)) return "XYZ rewrite using a confirmed number from the master or confirmed-numbers list.";
  return "Rewritten to match the posting using only master facts.";
}

export function applyHunks(base: string, hunks: ChangeHunk[]): string {
  const diff = diffLines(base, reconstruct(base, hunks.map((h) => ({ ...h, accepted: true }))));
  void diff;
  const accepted = hunks.filter((h) => h.accepted);
  const rejected = hunks.filter((h) => !h.accepted);
  let next = reconstructFromAccepted(base, hunks);
  if (!accepted.length && rejected.length) return base;
  void next;
  next = reconstructFromAccepted(base, hunks);
  return next;
}

function reconstruct(base: string, hunks: ChangeHunk[]): string {
  return reconstructFromAccepted(base, hunks);
}

export function reconstructFromAccepted(base: string, hunks: ChangeHunk[]): string {
  const proposedGuess = applySequential(base, hunks, true);
  const fullDiff = diffLines(base, proposedGuess);
  void fullDiff;
  return applySequential(base, hunks, false);
}

function applySequential(base: string, hunks: ChangeHunk[], allAccepted: boolean): string {
  const lines = base.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let li = 0;
  const queue = [...hunks];

  const take = (pred: (h: ChangeHunk) => boolean): ChangeHunk | undefined => {
    const idx = queue.findIndex(pred);
    if (idx === -1) return undefined;
    return queue.splice(idx, 1)[0];
  };

  while (li < lines.length || queue.length) {
    const line = li < lines.length ? lines[li] : null;
    const removed = line !== null ? take((h) => (h.kind === "removed" || h.kind === "changed") && h.before === line) : undefined;
    if (removed) {
      const useNew = allAccepted || removed.accepted;
      if (removed.kind === "changed") out.push(useNew ? removed.after : removed.before);
      else if (!useNew) out.push(removed.before);
      li += 1;
      continue;
    }
    const added = take((h) => h.kind === "added" && (line === null || true) && peekAddedHere(h, line, queue));
    if (added && (allAccepted || added.accepted)) {
      out.push(added.after);
      continue;
    }
    if (added && !added.accepted && !allAccepted) {
      continue;
    }
    if (line !== null) {
      out.push(line);
      li += 1;
      continue;
    }
    break;
  }
  return out.join("\n");
}

function peekAddedHere(h: ChangeHunk, line: string | null, queue: ChangeHunk[]): boolean {
  void queue;
  void line;
  return h.kind === "added";
}

export function applyReview(base: string, proposed: string, hunks: ChangeHunk[]): string {
  const diff = diffLines(base, proposed);
  const byId = new Map(hunks.map((h) => [h.id, h]));
  const out: string[] = [];
  let hunkIndex = 0;
  for (const line of diff) {
    if (line.kind === "equal") {
      out.push(line.after);
      continue;
    }
    const hunk = hunks[hunkIndex] ?? [...byId.values()][hunkIndex];
    hunkIndex += 1;
    const accepted = hunk ? hunk.accepted : true;
    if (line.kind === "change") out.push(accepted ? (hunk?.after ?? line.after) : line.before);
    else if (line.kind === "add") {
      if (accepted) out.push(hunk?.after ?? line.after);
    } else if (line.kind === "del") {
      if (!accepted) out.push(line.before);
    }
  }
  return out.join("\n");
}

export function sideBySide(beforeText: string, afterText: string): Array<{ left: string; right: string; kind: DiffKind }> {
  return diffLines(beforeText, afterText).map((d) => ({
    left: d.kind === "add" ? "" : d.before,
    right: d.kind === "del" ? "" : d.after,
    kind: d.kind,
  }));
}
