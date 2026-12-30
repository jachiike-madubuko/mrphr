"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { APPLICATION_STAGES, isApplicationStage, stageLabel, stageTagClass, type ApplicationStage } from "@/lib/stages";
import { Button, Card, Field, Input, KpiTile, Notice, SectionHead, Select, StatusDot, Tabs, Tag, Textarea } from "@/components/ui";

type CriticResult = {
  approved: boolean;
  scores: Record<string, number>;
  actionable_feedback: string[];
};

type FitReport = {
  score: number;
  verdict: string;
  matchedSkills: string[];
  gaps: string[];
  keywords: Array<{ keyword: string; count: number; status: string }>;
  acronymFlags: string[];
};

type ChangeHunk = {
  id: string;
  kind: "added" | "removed" | "changed";
  before: string;
  after: string;
  reason: string;
  accepted: boolean;
};

type CommitRow = {
  id: string;
  branch_id: string;
  parent_id: string | null;
  parent_commit_id: string | null;
  message: string;
  author: string;
  content: string;
  critic_json: CriticResult | null;
  fit_json: FitReport | null;
  llm_passes: Array<{ pass: number; writerNotes: string[]; deterministic: CriticResult; llmCritic: CriticResult | null }> | null;
  created_at: string;
};

type BranchView = {
  id: string;
  name: string;
  kind: string;
  parent_id: string | null;
  parent_branch_id: string | null;
  company: string | null;
  role: string | null;
  job_title: string | null;
  jd_text: string | null;
  jd_url: string | null;
  application_stage: ApplicationStage;
  applied_at: string | null;
  close_date: string | null;
  apply_url: string | null;
  next_step: string | null;
  head: CommitRow | null;
  commitCount: number;
};

type Pending = {
  id: string;
  proposed_content: string;
  changes_json: ChangeHunk[];
  critic_json: CriticResult | null;
  fit_json: FitReport | null;
  llm_passes: CommitRow["llm_passes"];
};

type State = {
  viewer: { name: string; simulated: boolean };
  llmAvailable: boolean;
  storageMode: "neon" | "postgres" | "fallback";
  master: string;
  branches: BranchView[];
  pending: Pending | null;
  activeBranchId: string | null;
  commits: CommitRow[];
};

type DiffLine = { kind: string; before: string; after: string };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function highlightNeeds(text: string) {
  const parts = text.split(/(\[(?:NEEDS_DATA|PENDING NUMBER|PENDING|BLANK)[^\]]*\])/g);
  return parts.map((part, i) =>
    /^\[(?:NEEDS_DATA|PENDING NUMBER|PENDING|BLANK)/.test(part) ? (
      <mark key={i} className="needs-data">
        {part}
      </mark>
    ) : (
      <span key={i}>{part}</span>
    ),
  );
}

function branchStage(branch: BranchView): ApplicationStage {
  return isApplicationStage(branch.application_stage) ? branch.application_stage : "saved";
}

function BranchDag({
  branches,
  activeId,
  onSelect,
}: {
  branches: BranchView[];
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  const depth = (id: string | null, seen = 0): number => {
    if (!id || seen > 8) return 0;
    const node = branches.find((b) => b.id === id);
    if (!node?.parent_id) return 0;
    return 1 + depth(node.parent_id, seen + 1);
  };
  const nodes = branches.map((b, i) => ({
    ...b,
    x: 28 + depth(b.id) * 250,
    y: 28 + i * 52,
  }));
  const height = Math.max(160, 48 + nodes.length * 52);
  const width = Math.max(680, 80 + Math.max(...nodes.map((n) => n.x), 0) + 280);
  return (
    <svg className="dag-svg" viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Resume branch tree">
      {nodes.map((n) => {
        const parent = nodes.find((p) => p.id === n.parent_id);
        if (!parent) return null;
        return (
          <path
            key={`e-${n.id}`}
            className="dag-edge"
            d={`M ${parent.x + 10} ${parent.y} C ${parent.x + 70} ${parent.y}, ${n.x - 40} ${n.y}, ${n.x} ${n.y}`}
            fill="none"
            strokeWidth="1.5"
          />
        );
      })}
      {nodes.map((n) => (
        <g key={n.id} onClick={() => onSelect(n.id)} style={{ cursor: "pointer" }}>
          <circle
            cx={n.x}
            cy={n.y}
            r="8"
            className={`dag-node ${n.id === activeId ? "is-active" : ""} ${n.kind === "master" ? "is-master" : ""}`}
          />
          <text className="dag-label" x={n.x + 16} y={n.y + 4} fontFamily="IBM Plex Mono, monospace" fontSize="11">
            {n.name.length > 36 ? `${n.name.slice(0, 34)}…` : n.name}
          </text>
          {n.kind !== "master" && (
            <text className="dag-stage" x={n.x + 16} y={n.y + 16} fontFamily="Plus Jakarta Sans, sans-serif" fontSize="10">
              {stageLabel(branchStage(n))}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}

export function MorpherApp() {
  const [state, setState] = useState<State | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState("Loading master and the seeded Kimpton branch.");
  const [busy, setBusy] = useState(false);
  const [jdText, setJdText] = useState("");
  const [jdUrl, setJdUrl] = useState("");
  const [tab, setTab] = useState<"diff" | "side" | "preview" | "history" | "critic">("diff");
  const [masterOpen, setMasterOpen] = useState(false);
  const [masterDraft, setMasterDraft] = useState("");
  const [forkOpen, setForkOpen] = useState(false);
  const [forkRole, setForkRole] = useState("restaurant-manager");
  const [editContent, setEditContent] = useState("");
  const [compareFrom, setCompareFrom] = useState("");
  const [compareTo, setCompareTo] = useState("");
  const [compareDiff, setCompareDiff] = useState<DiffLine[] | null>(null);
  const [showExportGate, setShowExportGate] = useState(false);
  const [changes, setChanges] = useState<ChangeHunk[]>([]);
  const [stageDraft, setStageDraft] = useState<ApplicationStage>("saved");
  const [appliedAtDraft, setAppliedAtDraft] = useState("");
  const [closeDateDraft, setCloseDateDraft] = useState("");
  const [applyUrlDraft, setApplyUrlDraft] = useState("");
  const [nextStepDraft, setNextStepDraft] = useState("");

  const active = state?.branches.find((b) => b.id === state.activeBranchId) ?? null;
  const pending = state?.pending ?? null;
  const critic = pending?.critic_json ?? active?.head?.critic_json ?? null;
  const fit = pending?.fit_json ?? active?.head?.fit_json ?? null;
  const displayContent = pending?.proposed_content ?? active?.head?.content ?? "";

  const load = useCallback(async (branchId?: string | null) => {
    const q = branchId ? `?branchId=${encodeURIComponent(branchId)}` : "";
    const data = await api<State>(`/api/state${q}`);
    setState(data);
    setNotice(`Checked out ${data.branches.find((b) => b.id === data.activeBranchId)?.name ?? "main"}.`);
    setMasterDraft(data.master);
    setChanges(data.pending?.changes_json ?? []);
    setEditContent(data.pending?.proposed_content ?? data.branches.find((b) => b.id === data.activeBranchId)?.head?.content ?? "");
    const branch = data.branches.find((b) => b.id === data.activeBranchId);
    if (branch?.jd_text) setJdText(branch.jd_text);
    if (branch?.jd_url) setJdUrl(branch.jd_url);
    setStageDraft(branch?.application_stage && isApplicationStage(branch.application_stage) ? branch.application_stage : "saved");
    setAppliedAtDraft(branch?.applied_at ?? "");
    setCloseDateDraft(branch?.close_date ?? "");
    setApplyUrlDraft(branch?.apply_url ?? branch?.jd_url ?? "");
    setNextStepDraft(branch?.next_step ?? "");
    if (data.commits.length >= 2) {
      setCompareFrom(data.commits[0].id);
      setCompareTo(data.commits[data.commits.length - 1].id);
    } else if (data.commits[0]) {
      setCompareFrom(data.commits[0].id);
      setCompareTo(data.commits[0].id);
    }
    return data;
  }, []);

  useEffect(() => {
    load().catch((err: unknown) => setError(err instanceof Error ? err.message : "Failed to load"));
  }, [load]);

  const inlineDiff = useMemo(() => {
    if (!active?.head) return [];
    const before = (pending ? active.head.content : state?.master ?? "").split("\n");
    const after = displayContent.split("\n");
    const max = Math.max(before.length, after.length);
    const rows: DiffLine[] = [];
    for (let i = 0; i < max; i++) {
      const b = before[i] ?? "";
      const a = after[i] ?? "";
      if (b === a) rows.push({ kind: "equal", before: b, after: a });
      else if (!b) rows.push({ kind: "add", before: "", after: a });
      else if (!a) rows.push({ kind: "del", before: b, after: "" });
      else rows.push({ kind: "change", before: b, after: a });
    }
    return rows;
  }, [active, displayContent, pending, state?.master]);

  async function checkout(id: string) {
    setBusy(true);
    setError(null);
    try {
      await load(id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Checkout failed");
    } finally {
      setBusy(false);
    }
  }

  async function fetchJd() {
    setBusy(true);
    setError(null);
    try {
      const data = await api<{ text: string; finalUrl: string }>("/api/jd", {
        method: "POST",
        body: JSON.stringify({ url: jdUrl }),
      });
      setJdText(data.text);
      setNotice("Fetched the posting. Review the extracted text, then morph.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fetch failed. Paste the job text instead.");
    } finally {
      setBusy(false);
    }
  }

  async function morph() {
    if (!state) return;
    setBusy(true);
    setError(null);
    try {
      const parentId = active?.id ?? state.branches.find((b) => b.name === "main")?.id;
      const result = await api<{ branchId: string; warning: string | null; usedLlm: boolean }>("/api/morph", {
        method: "POST",
        body: JSON.stringify({
          jdText,
          jdUrl,
          parentBranchId: parentId,
          kind: "job",
        }),
      });
      await load(result.branchId);
      setTab("diff");
      setNotice(
        result.usedLlm
          ? "Writer finished. Review each change, then commit."
          : "Deterministic morph finished (no Gemini key). Review each change, then commit.",
      );
      if (result.warning) setError(result.warning);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Morph failed");
    } finally {
      setBusy(false);
    }
  }

  async function updateReview(next: ChangeHunk[], commit = false) {
    if (!active) return;
    setBusy(true);
    setError(null);
    try {
      const result = await api<{ content?: string; commit?: CommitRow }>("/api/review", {
        method: "POST",
        body: JSON.stringify({
          branchId: active.id,
          changes: next,
          commit,
          message: "review: accept or reject tailored lines",
        }),
      });
      if (commit) {
        await load(active.id);
        setNotice("Committed the reviewed branch.");
      } else {
        setChanges(next);
        if (result.content) setEditContent(result.content);
        await load(active.id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review update failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveEdit() {
    if (!active) return;
    setBusy(true);
    try {
      await api("/api/commit", {
        method: "POST",
        body: JSON.stringify({ branchId: active.id, content: editContent, message: "edit: inline resume change" }),
      });
      await load(active.id);
      setNotice("Saved an edit commit.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setBusy(false);
    }
  }

  async function saveMaster() {
    setBusy(true);
    try {
      await api("/api/master", { method: "POST", body: JSON.stringify({ content: masterDraft }) });
      await load(active?.id);
      setNotice("Master updated.");
      setMasterOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Master save failed");
    } finally {
      setBusy(false);
    }
  }

  async function forkRoleBranch() {
    if (!active) return;
    setBusy(true);
    try {
      const created = await api<{ branch: { id: string } }>("/api/branch", {
        method: "POST",
        body: JSON.stringify({
          parentBranchId: active.id,
          role: forkRole,
          kind: "general",
          name: `resume/general_${forkRole.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
        }),
      });
      await load(created.branch.id);
      setForkOpen(false);
      setNotice("Created a general-role branch.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Fork failed");
    } finally {
      setBusy(false);
    }
  }

  async function revert(commitId: string) {
    if (!active) return;
    setBusy(true);
    try {
      await api("/api/revert", { method: "POST", body: JSON.stringify({ branchId: active.id, commitId }) });
      await load(active.id);
      setNotice("Reverted by adding a new commit.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Revert failed");
    } finally {
      setBusy(false);
    }
  }

  async function runCompare() {
    if (!compareFrom || !compareTo) return;
    const data = await api<{ inline: DiffLine[] }>(`/api/diff?from=${compareFrom}&to=${compareTo}`);
    setCompareDiff(data.inline);
    setTab("history");
  }

  async function saveStage() {
    if (!active || active.kind === "master") return;
    setBusy(true);
    setError(null);
    try {
      await api("/api/stage", {
        method: "POST",
        body: JSON.stringify({
          branchId: active.id,
          applicationStage: stageDraft,
          appliedAt: appliedAtDraft || null,
          closeDate: closeDateDraft || null,
          applyUrl: applyUrlDraft || null,
          nextStep: nextStepDraft || null,
        }),
      });
      await load(active.id);
      setNotice(`Saved ${stageLabel(stageDraft)} for ${active.company ?? active.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Stage save failed");
    } finally {
      setBusy(false);
    }
  }

  function download(format: "md" | "pdf" | "docx") {
    if (!active) return;
    window.location.href = `/api/export?branchId=${encodeURIComponent(active.id)}&format=${format}`;
    setShowExportGate(false);
  }

  if (!state) {
    return (
      <div className="page-grid">
        <p>{error ?? "Loading Resume Morpher…"}</p>
      </div>
    );
  }

  const storageLabel =
    state.storageMode === "neon" ? "Neon Postgres" : state.storageMode === "postgres" ? "Postgres" : "in-memory fallback";

  return (
    <div className="page-grid">
      <header className="masthead">
        <div className="masthead-copy">
          <span className="label">Versioned resume workbench</span>
          <h1 className="headline">
            Resume <strong>Morpher</strong>
          </h1>
          <p className="masthead-lede">
            Keep one master resume, fork a branch for a posting or a general role, inspect every line change, and export a
            single-column file. Facts stay inside the master and the confirmed-numbers list.
          </p>
          <div className="meta-dots">
            <StatusDot tone={state.viewer.simulated ? "off" : "ready"} label={`Signed in as ${state.viewer.name || "viewer"}`} />
            <StatusDot tone={state.llmAvailable ? "ready" : "off"} label={state.llmAvailable ? "Gemini writer ready" : "Gemini writer off"} />
            <StatusDot tone={state.storageMode === "fallback" ? "off" : "ready"} label={storageLabel} />
          </div>
        </div>
        <div className="masthead-actions">
          <Button variant="secondary" onClick={() => setMasterOpen((v) => !v)}>
            Edit master
          </Button>
          <Button variant="primary" onClick={() => setForkOpen((v) => !v)}>
            Fork general role
          </Button>
        </div>
      </header>

      <Notice tone={error ? "error" : "default"} onDismiss={() => setError(null)}>
        {error ?? notice}
      </Notice>

      {masterOpen && (
        <section className="master-drawer is-open">
          <SectionHead
            title="Master resume (Markdown)"
            actions={
              <Button variant="ghost" compact onClick={() => setMasterOpen(false)}>
                Close
              </Button>
            }
          />
          <Textarea resume style={{ minHeight: 280 }} value={masterDraft} onChange={(e) => setMasterDraft(e.target.value)} />
          <Button variant="primary" disabled={busy} onClick={saveMaster}>
            Commit master
          </Button>
        </section>
      )}

      {forkOpen && (
        <section className="fork-panel is-open">
          <SectionHead title="Fork a general-role branch" />
          <div className="field-row">
            <Field label="Role slug" htmlFor="fork-role">
              <Input id="fork-role" compact mono value={forkRole} onChange={(e) => setForkRole(e.target.value)} />
            </Field>
            <Button variant="primary" disabled={busy} onClick={forkRoleBranch}>
              Create resume/general_{forkRole}
            </Button>
          </div>
        </section>
      )}

      <Card className="branch-bar">
        <SectionHead label="Repository topology" title="Branch graph and checkout" />
        <div className="branch-grid">
          <div className="dag-container">
            <span className="label">Click a node to checkout</span>
            <BranchDag branches={state.branches} activeId={state.activeBranchId} onSelect={checkout} />
          </div>
          <div className="branch-list" role="list">
            {state.branches.map((b) => (
              <button
                key={b.id}
                type="button"
                className={`branch-item ${b.id === state.activeBranchId ? "is-active" : ""}`}
                onClick={() => checkout(b.id)}
              >
                <div className="branch-item-meta">
                  <span className="branch-name">{b.name}</span>
                  <span className="branch-sub">
                    {b.job_title ?? b.role ?? "Master inventory"} · {b.commitCount} commits
                  </span>
                </div>
                <span className="branch-tags">
                  <Tag tone={b.kind === "master" ? "master" : b.kind === "general" ? "role" : "default"}>{b.kind}</Tag>
                  {b.kind !== "master" && (
                    <Tag className={stageTagClass(branchStage(b))}>
                      <StatusDot tone={branchStage(b)} label={stageLabel(branchStage(b))} />
                    </Tag>
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>
      </Card>

      <Card>
        <SectionHead label="Application pipeline" title="Board by stage" />
        <div className="stage-board">
          {APPLICATION_STAGES.map((stage) => {
            const cards = state.branches.filter((b) => b.kind !== "master" && b.application_stage === stage);
            return (
              <div key={stage} className="stage-column">
                <div className="stage-column-head">
                  <Tag className={stageTagClass(stage)}>
                    <StatusDot tone={stage} label={stageLabel(stage)} />
                  </Tag>
                  <span className="helper-text">{cards.length}</span>
                </div>
                {cards.length === 0 && <p className="helper-text">None</p>}
                {cards.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={`stage-card ${b.id === state.activeBranchId ? "is-active" : ""}`}
                    onClick={() => checkout(b.id)}
                  >
                    <strong>{b.company ?? b.name}</strong>
                    <span>{b.job_title ?? b.role ?? b.name}</span>
                    {b.applied_at && <span className="helper-text">Applied {b.applied_at}</span>}
                    {b.next_step && <span className="helper-text">{b.next_step}</span>}
                  </button>
                ))}
              </div>
            );
          })}
        </div>
      </Card>

      {active && active.kind !== "master" && (
        <Card>
          <SectionHead
            label="Active application"
            title={
              <>
                {active.company ?? active.name}{" "}
                <Tag className={stageTagClass(branchStage(active))}>
                  <StatusDot tone={branchStage(active)} label={stageLabel(branchStage(active))} />
                </Tag>
              </>
            }
          />
          <div className="stage-form">
            <Field label="Stage" htmlFor="application-stage">
              <Select
                id="application-stage"
                compact
                value={stageDraft}
                onChange={(e) => {
                  const next = e.target.value;
                  if (isApplicationStage(next)) setStageDraft(next);
                }}
              >
                {APPLICATION_STAGES.map((stage) => (
                  <option key={stage} value={stage}>
                    {stageLabel(stage)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Applied date" htmlFor="applied-at">
              <Input id="applied-at" compact type="date" value={appliedAtDraft} onChange={(e) => setAppliedAtDraft(e.target.value)} />
            </Field>
            <Field label="Close date" htmlFor="close-date">
              <Input id="close-date" compact type="date" value={closeDateDraft} onChange={(e) => setCloseDateDraft(e.target.value)} />
            </Field>
            <Field label="Apply URL" htmlFor="apply-url">
              <Input id="apply-url" compact mono value={applyUrlDraft} onChange={(e) => setApplyUrlDraft(e.target.value)} placeholder="https://" />
            </Field>
            <Field label="Next step" htmlFor="next-step" className="stage-form-wide">
              <Input
                id="next-step"
                compact
                value={nextStepDraft}
                onChange={(e) => setNextStepDraft(e.target.value)}
                placeholder="Follow up, interview prep, waiting on reply"
              />
            </Field>
            <Button variant="primary" disabled={busy} onClick={saveStage}>
              Save stage
            </Button>
          </div>
        </Card>
      )}

      <section className="kpi-grid">
        <KpiTile
          featured
          label="Fit score"
          value={fit ? `${fit.score}%` : "--"}
          detail={fit?.verdict ?? "Open a branch with a posting"}
        />
        <KpiTile
          label="Keyword coverage"
          value={fit ? `${fit.keywords.filter((k) => k.status === "ok").length} / ${fit.keywords.length}` : "--"}
          detail="Target 2-3 uses; flag stuffing over 4"
        />
        <KpiTile
          label="Critic"
          value={critic ? (critic.approved ? "PASS" : "HOLD") : "--"}
          warn={Boolean(critic && !critic.approved)}
          detail={
            critic ? (
              <StatusDot tone={critic.approved ? "pass" : "hold"} label={`${critic.actionable_feedback.length} findings`} />
            ) : (
              "Runs on every branch"
            )
          }
        />
        <KpiTile
          label="ATS format"
          value={critic ? `${critic.scores.ats_format ?? 0}` : "--"}
          detail="Single column, plain Markdown"
        />
      </section>

      <div className="workspace-grid">
        <div className="panel-stack">
          <Card>
            <SectionHead label="Target specification" title="Job description or link" />
            <div className="field-row">
              <Field label="Job posting URL" htmlFor="jd-url">
                <Input id="jd-url" compact mono value={jdUrl} onChange={(e) => setJdUrl(e.target.value)} placeholder="https://" />
              </Field>
              <Button variant="secondary" disabled={busy} onClick={fetchJd}>
                Fetch link
              </Button>
            </div>
            <p className="helper-text">If the site blocks the fetch, paste the job text below.</p>
            <Field label="Job description text" htmlFor="jd-text">
              <Textarea id="jd-text" style={{ minHeight: 180 }} value={jdText} onChange={(e) => setJdText(e.target.value)} />
            </Field>
            <Button variant="primary" disabled={busy} onClick={morph}>
              Morph a new branch from {active?.name ?? "main"}
            </Button>
          </Card>

          <Card>
            <SectionHead
              label="Honest fit report"
              title="Matches, gaps, keywords"
              actions={<Tag>{fit?.verdict ?? "No report yet"}</Tag>}
            />
            <div className="keyword-grid">
              {(fit?.keywords ?? []).map((k) => (
                <div key={k.keyword} className="keyword-group">
                  <strong className="mono">{k.keyword}</strong>
                  <span className="helper-text">
                    {k.count} uses · {k.status}
                    {k.status === "stuffing" ? " (over 4)" : ""}
                  </span>
                </div>
              ))}
              {(fit?.gaps ?? []).map((g) => (
                <p key={g} className="helper-text">
                  Gap: {g}
                </p>
              ))}
              {(fit?.acronymFlags ?? []).map((a) => (
                <p key={a} className="helper-text">
                  Unexpanded acronym: {a}
                </p>
              ))}
            </div>
          </Card>
        </div>

        <div className="panel-stack">
          <Card>
            <SectionHead
              label={`HEAD → ${active?.name}`}
              title="Diff, review, export"
              actions={
                <Button variant="secondary" compact onClick={() => setShowExportGate(true)}>
                  Export
                </Button>
              }
            />

            {showExportGate && (
              <Card nested style={{ marginBottom: 12 }}>
                <p className="helper-text">Critic runs before export. Review the scorecard, then download.</p>
                <div className="score-grid">
                  {critic &&
                    Object.entries(critic.scores).map(([k, v]) => (
                      <div key={k} className={`score-tile ${v < 100 ? "is-fail" : "is-pass"}`}>
                        <span className="label">{k.replace(/_/g, " ")}</span>
                        <strong>{v}</strong>
                      </div>
                    ))}
                </div>
                {critic?.actionable_feedback.map((f) => (
                  <p key={f} className="helper-text">
                    {f}
                  </p>
                ))}
                <div className="field-row">
                  <Button variant="primary" onClick={() => download("pdf")}>
                    PDF
                  </Button>
                  <Button variant="secondary" onClick={() => download("docx")}>
                    DOCX
                  </Button>
                  <Button variant="secondary" onClick={() => download("md")}>
                    Markdown
                  </Button>
                </div>
              </Card>
            )}

            <Tabs
              value={tab}
              onChange={setTab}
              items={[
                ["diff", "Inline diff"],
                ["side", "Side by side"],
                ["preview", "Preview and edit"],
                ["history", "History and revert"],
                ["critic", "Critic scorecard"],
              ]}
            />

            {tab === "diff" && (
              <div className="tab-panel is-active">
                {pending && (
                  <div className="diff-toolbar">
                    <span className="mono">{changes.length} proposed changes</span>
                    <Button variant="primary" compact disabled={busy} onClick={() => updateReview(changes, true)}>
                      Commit accepted changes
                    </Button>
                  </div>
                )}
                {(pending ? changes : []).map((hunk) => (
                  <article key={hunk.id} className={`change-card ${hunk.accepted ? "" : "is-rejected"}`}>
                    <div className="diff-hunk-head">
                      <span className="diff-hunk-title">
                        {hunk.kind} · {hunk.reason}
                      </span>
                    </div>
                    {hunk.before && (
                      <div className="diff-line is-del">
                        <span className="diff-sigil">-</span>
                        <span className="diff-text">{highlightNeeds(hunk.before)}</span>
                      </div>
                    )}
                    {hunk.after && (
                      <div className="diff-line is-add">
                        <span className="diff-sigil">+</span>
                        <span className="diff-text">{highlightNeeds(hunk.after)}</span>
                      </div>
                    )}
                    <div className="inline-editor">
                      <Textarea
                        resume
                        value={hunk.after}
                        onChange={(e) =>
                          setChanges((prev) => prev.map((c) => (c.id === hunk.id ? { ...c, after: e.target.value } : c)))
                        }
                      />
                    </div>
                    <div className="change-actions">
                      <Button
                        variant="secondary"
                        compact
                        onClick={() => {
                          const next = changes.map((c) => (c.id === hunk.id ? { ...c, accepted: true } : c));
                          setChanges(next);
                          void updateReview(next, false);
                        }}
                      >
                        Accept
                      </Button>
                      <Button
                        variant="danger"
                        compact
                        onClick={() => {
                          const next = changes.map((c) => (c.id === hunk.id ? { ...c, accepted: false } : c));
                          setChanges(next);
                          void updateReview(next, false);
                        }}
                      >
                        Reject
                      </Button>
                      <Button variant="ghost" compact onClick={() => updateReview(changes, false)}>
                        Apply edit
                      </Button>
                    </div>
                  </article>
                ))}
                {!pending && (
                  <p className="helper-text">Showing this branch against the master. Open History to diff two commits.</p>
                )}
                {!pending && (
                  <div className="diff-lines">
                    {inlineDiff.map((d, i) => (
                      <div key={`all-${i}`} className={`diff-line ${d.kind === "equal" ? "is-ctx" : d.kind === "del" ? "is-del" : "is-add"}`}>
                        <span className="diff-sigil">{d.kind === "equal" ? " " : d.kind === "del" ? "-" : "+"}</span>
                        <span className="diff-text">{highlightNeeds(d.after || d.before)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "side" && (
              <div className="tab-panel is-active">
                <div className="side-by-side">
                  <pre className="side-pane">{pending ? active?.head?.content : state.master}</pre>
                  <pre className="side-pane">{displayContent}</pre>
                </div>
              </div>
            )}

            {tab === "preview" && (
              <div className="tab-panel is-active">
                <Textarea resume style={{ minHeight: 360 }} value={editContent} onChange={(e) => setEditContent(e.target.value)} />
                <Button variant="primary" disabled={busy} onClick={saveEdit}>
                  Commit edit
                </Button>
                <article className="ats-sheet">
                  {displayContent.split("\n").map((line, i) => (
                    <div key={i}>{highlightNeeds(line)}</div>
                  ))}
                </article>
              </div>
            )}

            {tab === "history" && (
              <div className="tab-panel is-active">
                {(state.commits ?? []).map((c) => (
                  <div key={c.id} className="history-row">
                    <span className="mono">{c.id.slice(-6)}</span>
                    <div>
                      <strong>{c.message}</strong>
                      <div className="helper-text">
                        {c.author} · {new Date(c.created_at).toLocaleString()}
                      </div>
                    </div>
                    <Button variant="ghost" compact onClick={() => revert(c.id)}>
                      Revert
                    </Button>
                  </div>
                ))}
                <div className="field-row">
                  <Select value={compareFrom} onChange={(e) => setCompareFrom(e.target.value)}>
                    {state.commits.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.message}
                      </option>
                    ))}
                  </Select>
                  <Select value={compareTo} onChange={(e) => setCompareTo(e.target.value)}>
                    {state.commits.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.message}
                      </option>
                    ))}
                  </Select>
                  <Button variant="secondary" onClick={runCompare}>
                    Diff these versions
                  </Button>
                </div>
                {compareDiff && (
                  <div className="diff-lines">
                    {compareDiff.map((d, i) => (
                      <div key={i} className={`diff-line ${d.kind === "equal" ? "is-ctx" : d.kind === "del" ? "is-del" : "is-add"}`}>
                        <span className="diff-sigil">{d.kind === "equal" ? " " : d.kind === "del" ? "-" : "+"}</span>
                        <span className="diff-text">{d.after || d.before}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "critic" && (
              <div className="tab-panel is-active">
                <div className="score-grid">
                  {critic &&
                    Object.entries(critic.scores).map(([k, v]) => (
                      <div key={k} className={`score-tile ${v < 100 ? "is-fail" : "is-pass"}`}>
                        <span className="label">{k.replace(/_/g, " ")}</span>
                        <strong>{v}</strong>
                      </div>
                    ))}
                </div>
                {(critic?.actionable_feedback ?? []).map((f) => (
                  <p key={f} className="helper-text">
                    {highlightNeeds(f)}
                  </p>
                ))}
                {(pending?.llm_passes ?? active?.head?.llm_passes ?? []).map((pass) => (
                  <div key={pass.pass}>
                    <span className="label">Pass {pass.pass} critic JSON</span>
                    <pre className="pass-json">{JSON.stringify({ deterministic: pass.deterministic, llmCritic: pass.llmCritic, notes: pass.writerNotes }, null, 2)}</pre>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
