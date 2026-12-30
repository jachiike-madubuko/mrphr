"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { APPLICATION_STAGES, isApplicationStage, stageLabel, stageTagClass, type ApplicationStage } from "@/lib/stages";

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
            d={`M ${parent.x + 10} ${parent.y} C ${parent.x + 70} ${parent.y}, ${n.x - 40} ${n.y}, ${n.x} ${n.y}`}
            fill="none"
            stroke="#8d8d8d"
            strokeWidth="1.5"
          />
        );
      })}
      {nodes.map((n) => (
        <g key={n.id} onClick={() => onSelect(n.id)} style={{ cursor: "pointer" }}>
          <circle cx={n.x} cy={n.y} r="8" fill={n.id === activeId ? "#0f62fe" : n.kind === "master" ? "#161616" : "#ffffff"} stroke="#0f62fe" />
          <text x={n.x + 16} y={n.y + 4} fontFamily="IBM Plex Mono, monospace" fontSize="11" fill="#161616">
            {n.name.length > 36 ? `${n.name.slice(0, 34)}…` : n.name}
          </text>
          {n.kind !== "master" && (
            <text x={n.x + 16} y={n.y + 16} fontFamily="IBM Plex Sans, sans-serif" fontSize="10" fill="#0f62fe">
              {stageLabel(isApplicationStage(n.application_stage) ? n.application_stage : "saved")}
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

  return (
    <div className="page-grid">
      <header className="masthead">
        <div className="masthead-copy">
          <span className="label">Versioned resume workbench // master + JD branches</span>
          <h1 className="headline">
            Resume <strong>Morpher</strong>
          </h1>
          <p className="masthead-lede">
            Keep one master resume, fork a branch for a posting or a general role, inspect every line change, and export a
            single-column file. Facts stay inside the master and the confirmed-numbers list.
          </p>
          <p className="viewer-chip">
            Signed in as {state.viewer.name || "viewer"}
            {state.viewer.simulated ? " (local simulated viewer)" : ""}. Gemini writer: {state.llmAvailable ? "ready" : "off until GEMINI_API_KEY is set"}.
            Storage: {state.storageMode === "neon" ? "Neon Postgres" : state.storageMode === "postgres" ? "Postgres" : "in-memory fallback until the Neon URL is set"}.
          </p>
        </div>
        <div className="masthead-actions">
          <button type="button" className="btn btn-secondary" onClick={() => setMasterOpen((v) => !v)}>
            Edit master
          </button>
          <button type="button" className="btn btn-primary" onClick={() => setForkOpen((v) => !v)}>
            Fork general role
          </button>
        </div>
      </header>

      <div className={`notice ${error ? "is-error" : ""}`} role="status">
        <span>{error ?? notice}</span>
        <button type="button" className="btn btn-ghost btn-compact" onClick={() => setError(null)}>
          Dismiss
        </button>
      </div>

      {masterOpen && (
        <section className="master-drawer is-open">
          <div className="section-head">
            <h2 className="section-title">Master resume (Markdown)</h2>
            <button type="button" className="btn btn-ghost btn-compact" onClick={() => setMasterOpen(false)}>
              Close
            </button>
          </div>
          <textarea className="textarea" style={{ minHeight: 280 }} value={masterDraft} onChange={(e) => setMasterDraft(e.target.value)} />
          <button type="button" className="btn btn-primary" disabled={busy} onClick={saveMaster}>
            Commit master
          </button>
        </section>
      )}

      {forkOpen && (
        <section className="fork-panel is-open">
          <div className="section-head">
            <h2 className="section-title">Fork a general-role branch</h2>
          </div>
          <div className="field-row">
            <div className="field-group">
              <label className="label" htmlFor="fork-role">
                Role slug
              </label>
              <input id="fork-role" className="input mono" value={forkRole} onChange={(e) => setForkRole(e.target.value)} />
            </div>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={forkRoleBranch}>
              Create resume/general_{forkRole}
            </button>
          </div>
        </section>
      )}

      <section className="layer branch-bar">
        <div className="branch-bar-header">
          <div>
            <span className="label">Repository topology</span>
            <h2 className="section-title">Branch graph and checkout</h2>
          </div>
        </div>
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
                  <span className={`tag ${b.kind === "master" ? "tag-master" : b.kind === "general" ? "tag-role" : ""}`}>{b.kind}</span>
                  {b.kind !== "master" && (
                    <span className={`tag ${stageTagClass(isApplicationStage(b.application_stage) ? b.application_stage : "saved")}`}>
                      {stageLabel(isApplicationStage(b.application_stage) ? b.application_stage : "saved")}
                    </span>
                  )}
                </span>
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="layer">
        <div className="section-head">
          <div>
            <span className="label">Application pipeline</span>
            <h2 className="section-title">Board by stage</h2>
          </div>
        </div>
        <div className="stage-board">
          {APPLICATION_STAGES.map((stage) => {
            const cards = state.branches.filter((b) => b.kind !== "master" && b.application_stage === stage);
            return (
              <div key={stage} className="stage-column">
                <div className="stage-column-head">
                  <span className={`tag ${stageTagClass(stage)}`}>{stageLabel(stage)}</span>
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
      </section>

      {active && active.kind !== "master" && (
        <section className="layer">
          <div className="section-head">
            <div>
              <span className="label">Active application</span>
              <h2 className="section-title">
                {active.company ?? active.name}{" "}
                <span className={`tag ${stageTagClass(isApplicationStage(active.application_stage) ? active.application_stage : "saved")}`}>
                  {stageLabel(isApplicationStage(active.application_stage) ? active.application_stage : "saved")}
                </span>
              </h2>
            </div>
          </div>
          <div className="stage-form">
            <div className="field-group">
              <label className="label" htmlFor="application-stage">
                Stage
              </label>
              <select
                id="application-stage"
                className="input"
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
              </select>
            </div>
            <div className="field-group">
              <label className="label" htmlFor="applied-at">
                Applied date
              </label>
              <input id="applied-at" className="input" type="date" value={appliedAtDraft} onChange={(e) => setAppliedAtDraft(e.target.value)} />
            </div>
            <div className="field-group">
              <label className="label" htmlFor="close-date">
                Close date
              </label>
              <input id="close-date" className="input" type="date" value={closeDateDraft} onChange={(e) => setCloseDateDraft(e.target.value)} />
            </div>
            <div className="field-group">
              <label className="label" htmlFor="apply-url">
                Apply URL
              </label>
              <input id="apply-url" className="input mono" value={applyUrlDraft} onChange={(e) => setApplyUrlDraft(e.target.value)} placeholder="https://" />
            </div>
            <div className="field-group stage-form-wide">
              <label className="label" htmlFor="next-step">
                Next step
              </label>
              <input id="next-step" className="input" value={nextStepDraft} onChange={(e) => setNextStepDraft(e.target.value)} placeholder="Follow up, interview prep, waiting on reply" />
            </div>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={saveStage}>
              Save stage
            </button>
          </div>
        </section>
      )}

      <section className="kpi-grid">
        <div className="kpi-tile key-tile">
          <span className="label">Fit score</span>
          <span className="kpi-value">{fit ? `${fit.score}%` : "--"}</span>
          <span className="kpi-delta">{fit?.verdict ?? "Open a branch with a posting"}</span>
        </div>
        <div className="kpi-tile">
          <span className="label">Keyword coverage</span>
          <span className="kpi-value">
            {fit ? `${fit.keywords.filter((k) => k.status === "ok").length} / ${fit.keywords.length}` : "--"}
          </span>
          <span className="kpi-delta">Target 2-3 uses; flag stuffing over 4</span>
        </div>
        <div className="kpi-tile">
          <span className="label">Critic</span>
          <span className="kpi-value">{critic ? (critic.approved ? "PASS" : "HOLD") : "--"}</span>
          <span className={`kpi-delta ${critic && !critic.approved ? "is-warn" : ""}`}>
            {critic ? `${critic.actionable_feedback.length} findings` : "Runs on every branch"}
          </span>
        </div>
        <div className="kpi-tile">
          <span className="label">ATS format</span>
          <span className="kpi-value">{critic ? `${critic.scores.ats_format ?? 0}` : "--"}</span>
          <span className="kpi-delta">Single column, plain Markdown</span>
        </div>
      </section>

      <div className="workspace-grid">
        <div className="panel-stack">
          <section className="layer">
            <div className="section-head">
              <div>
                <span className="label">Target specification</span>
                <h2 className="section-title">Job description or link</h2>
              </div>
            </div>
            <div className="field-row">
              <div className="field-group">
                <label className="label" htmlFor="jd-url">
                  Job posting URL
                </label>
                <input id="jd-url" className="input mono" value={jdUrl} onChange={(e) => setJdUrl(e.target.value)} placeholder="https://" />
              </div>
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={fetchJd}>
                Fetch link
              </button>
            </div>
            <p className="helper-text">If the site blocks the fetch, paste the job text below.</p>
            <div className="field-group">
              <label className="label" htmlFor="jd-text">
                Job description text
              </label>
              <textarea id="jd-text" className="textarea" style={{ minHeight: 180 }} value={jdText} onChange={(e) => setJdText(e.target.value)} />
            </div>
            <button type="button" className="btn btn-primary" disabled={busy} onClick={morph}>
              Morph a new branch from {active?.name ?? "main"}
            </button>
          </section>

          <section className="layer">
            <div className="section-head">
              <div>
                <span className="label">Honest fit report</span>
                <h2 className="section-title">Matches, gaps, keywords</h2>
              </div>
              <span className="tag">{fit?.verdict ?? "No report yet"}</span>
            </div>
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
          </section>
        </div>

        <div className="panel-stack">
          <section className="layer">
            <div className="section-head">
              <div>
                <span className="label">HEAD → {active?.name}</span>
                <h2 className="section-title">Diff, review, export</h2>
              </div>
              <div className="field-row" style={{ flex: "0 1 auto" }}>
                <button type="button" className="btn btn-secondary btn-compact" onClick={() => setShowExportGate(true)}>
                  Export
                </button>
              </div>
            </div>

            {showExportGate && (
              <div className="layer" style={{ marginBottom: 12 }}>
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
                  <button type="button" className="btn btn-primary" onClick={() => download("pdf")}>
                    PDF
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => download("docx")}>
                    DOCX
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={() => download("md")}>
                    Markdown
                  </button>
                </div>
              </div>
            )}

            <div className="tabs" role="tablist">
              {(
                [
                  ["diff", "Inline diff"],
                  ["side", "Side by side"],
                  ["preview", "Preview and edit"],
                  ["history", "History and revert"],
                  ["critic", "Critic scorecard"],
                ] as const
              ).map(([id, label]) => (
                <button key={id} type="button" className={`tab-btn ${tab === id ? "is-active" : ""}`} onClick={() => setTab(id)}>
                  {label}
                </button>
              ))}
            </div>

            {tab === "diff" && (
              <div className="tab-panel is-active">
                {pending && (
                  <div className="diff-toolbar">
                    <span className="mono">{changes.length} proposed changes</span>
                    <button type="button" className="btn btn-primary btn-compact" disabled={busy} onClick={() => updateReview(changes, true)}>
                      Commit accepted changes
                    </button>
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
                      <textarea
                        className="textarea"
                        value={hunk.after}
                        onChange={(e) =>
                          setChanges((prev) => prev.map((c) => (c.id === hunk.id ? { ...c, after: e.target.value } : c)))
                        }
                      />
                    </div>
                    <div className="change-actions">
                      <button
                        type="button"
                        className="btn btn-secondary btn-compact"
                        onClick={() => {
                          const next = changes.map((c) => (c.id === hunk.id ? { ...c, accepted: true } : c));
                          setChanges(next);
                          void updateReview(next, false);
                        }}
                      >
                        Accept
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-compact"
                        onClick={() => {
                          const next = changes.map((c) => (c.id === hunk.id ? { ...c, accepted: false } : c));
                          setChanges(next);
                          void updateReview(next, false);
                        }}
                      >
                        Reject
                      </button>
                      <button type="button" className="btn btn-ghost btn-compact" onClick={() => updateReview(changes, false)}>
                        Apply edit
                      </button>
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
                <textarea className="textarea" style={{ minHeight: 360 }} value={editContent} onChange={(e) => setEditContent(e.target.value)} />
                <button type="button" className="btn btn-primary" disabled={busy} onClick={saveEdit}>
                  Commit edit
                </button>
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
                      <div className="helper-text">{c.author} · {new Date(c.created_at).toLocaleString()}</div>
                    </div>
                    <button type="button" className="btn btn-ghost btn-compact" onClick={() => revert(c.id)}>
                      Revert
                    </button>
                  </div>
                ))}
                <div className="field-row">
                  <select className="select" value={compareFrom} onChange={(e) => setCompareFrom(e.target.value)}>
                    {state.commits.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.message}
                      </option>
                    ))}
                  </select>
                  <select className="select" value={compareTo} onChange={(e) => setCompareTo(e.target.value)}>
                    {state.commits.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.message}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="btn btn-secondary" onClick={runCompare}>
                    Diff these versions
                  </button>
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
          </section>
        </div>
      </div>
    </div>
  );
}
