"use client";

import { useMemo, useState } from "react";
import { isRoleKind } from "@/lib/kind";
import type { PullHunk } from "@/lib/role-diff";
import { isApplicationStage, stageLabel, stageTagClass, type ApplicationStage } from "@/lib/stages";

type ChangeHunk = {
  id: string;
  kind: "added" | "removed" | "changed";
  before: string;
  after: string;
  reason: string;
  accepted: boolean;
};

type CriticResult = {
  approved: boolean;
  scores: Record<string, number>;
  actionable_feedback: string[];
};

type BranchOption = {
  id: string;
  name: string;
  kind: string;
  parent_branch_id: string | null;
};

type RoleProposal = {
  id: string;
  source_branch_id: string;
  source_branch_name: string;
  reason: string;
  proposed_content: string;
  changes_json: ChangeHunk[];
  status: string;
};

type RoleChild = {
  id: string;
  name: string;
  company: string | null;
  job_title: string | null;
  application_stage: ApplicationStage;
  outcome: string;
  critic: CriticResult | null;
  locked: boolean;
};

type RoleAggregates = {
  jobs: number;
  applications: number;
  interviews: number;
  avg_factual_integrity: number | null;
  avg_anti_slop_compliance: number | null;
  avg_keyword_alignment: number | null;
  avg_bullet_structure: number | null;
  avg_ats_format: number | null;
};

type RolePull = {
  status: "none" | "pull" | "locked";
  roleName: string;
  hunks: PullHunk[];
};

type RoleContext = {
  roleBranchId: string | null;
  roleName: string | null;
  roleContent: string | null;
  proposals: RoleProposal[];
  pull: RolePull | null;
  children: RoleChild[];
  aggregates: RoleAggregates | null;
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function scoreText(critic: CriticResult | null): string {
  if (!critic) return "--";
  const values = Object.values(critic.scores);
  if (!values.length) return "--";
  return String(Math.round(values.reduce((sum, n) => sum + n, 0) / values.length));
}

export function RoleDashboard({
  roleName,
  context,
  onOpen,
}: {
  roleName: string;
  context: RoleContext;
  onOpen: (id: string) => void;
}) {
  const agg = context.aggregates;
  return (
    <section className="layer">
      <div className="section-head">
        <div>
          <span className="label">Role results</span>
          <h2 className="section-title">{roleName}</h2>
        </div>
      </div>
      <div className="kpi-grid">
        <div className="kpi-tile key-tile">
          <span className="label">Child jobs</span>
          <span className="kpi-value">{agg?.jobs ?? 0}</span>
          <span className="kpi-delta">Jobs parented to this role</span>
        </div>
        <div className="kpi-tile">
          <span className="label">Applications</span>
          <span className="kpi-value">{agg?.applications ?? 0}</span>
          <span className="kpi-delta">applied, interview, offer, closed</span>
        </div>
        <div className="kpi-tile">
          <span className="label">Interviews</span>
          <span className="kpi-value">{agg?.interviews ?? 0}</span>
          <span className="kpi-delta">interview or offer</span>
        </div>
        <div className="kpi-tile">
          <span className="label">Avg ATS</span>
          <span className="kpi-value">{agg?.avg_ats_format ?? "--"}</span>
          <span className="kpi-delta">
            factual {agg?.avg_factual_integrity ?? "--"} · keywords {agg?.avg_keyword_alignment ?? "--"}
          </span>
        </div>
      </div>
      <div className="role-table-wrap">
        <table className="role-table">
          <thead>
            <tr>
              <th>Job branch</th>
              <th>Stage</th>
              <th>Outcome</th>
              <th>Critic</th>
              <th>Lock</th>
            </tr>
          </thead>
          <tbody>
            {context.children.length === 0 && (
              <tr>
                <td colSpan={5}>No job branches under this role yet.</td>
              </tr>
            )}
            {context.children.map((child) => (
              <tr key={child.id}>
                <td>
                  <button type="button" className="btn btn-ghost btn-compact" onClick={() => onOpen(child.id)}>
                    {child.company ?? child.name}
                  </button>
                  <div className="helper-text">{child.job_title ?? child.name}</div>
                </td>
                <td>
                  <span className={`tag ${stageTagClass(isApplicationStage(child.application_stage) ? child.application_stage : "saved")}`}>
                    {stageLabel(isApplicationStage(child.application_stage) ? child.application_stage : "saved")}
                  </span>
                </td>
                <td>{child.outcome}</td>
                <td className="mono">{scoreText(child.critic)}</td>
                <td>{child.locked ? "sent version locked" : "open"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ProposalReview({
  proposals,
  busy,
  onReviewed,
  onError,
}: {
  proposals: RoleProposal[];
  busy: boolean;
  onReviewed: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [drafts, setDrafts] = useState<Record<string, ChangeHunk[]>>({});

  if (!proposals.length) {
    return (
      <section className="layer">
        <div className="section-head">
          <div>
            <span className="label">Feedback up</span>
            <h2 className="section-title">Role proposals</h2>
          </div>
        </div>
        <p className="helper-text">No pending proposals from child job branches.</p>
      </section>
    );
  }

  return (
    <section className="layer">
      <div className="section-head">
        <div>
          <span className="label">Feedback up</span>
          <h2 className="section-title">Role proposals</h2>
        </div>
      </div>
      {proposals.map((proposal) => {
        const hunks = drafts[proposal.id] ?? proposal.changes_json;
        return (
          <article key={proposal.id} className="change-card">
            <div className="diff-hunk-head">
              <span className="diff-hunk-title">
                {proposal.source_branch_name} · {proposal.reason}
              </span>
            </div>
            {hunks.map((hunk) => (
              <div key={hunk.id} className={`change-card ${hunk.accepted ? "" : "is-rejected"}`}>
                {hunk.before && (
                  <div className="diff-line is-del">
                    <span className="diff-sigil">-</span>
                    <span className="diff-text">{hunk.before}</span>
                  </div>
                )}
                {hunk.after && (
                  <div className="diff-line is-add">
                    <span className="diff-sigil">+</span>
                    <span className="diff-text">{hunk.after}</span>
                  </div>
                )}
                <div className="change-actions">
                  <button
                    type="button"
                    className="btn btn-secondary btn-compact"
                    onClick={() =>
                      setDrafts((prev) => ({
                        ...prev,
                        [proposal.id]: hunks.map((h) => (h.id === hunk.id ? { ...h, accepted: true } : h)),
                      }))
                    }
                  >
                    Accept hunk
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger btn-compact"
                    onClick={() =>
                      setDrafts((prev) => ({
                        ...prev,
                        [proposal.id]: hunks.map((h) => (h.id === hunk.id ? { ...h, accepted: false } : h)),
                      }))
                    }
                  >
                    Reject hunk
                  </button>
                </div>
              </div>
            ))}
            <div className="field-group">
              <label className="label" htmlFor={`note-${proposal.id}`}>
                Review note
              </label>
              <input
                id={`note-${proposal.id}`}
                className="input"
                value={notes[proposal.id] ?? ""}
                onChange={(e) => setNotes((prev) => ({ ...prev, [proposal.id]: e.target.value }))}
                placeholder="Why this belongs on the role, or why it stays job-only"
              />
            </div>
            <div className="field-row">
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={async () => {
                  try {
                    await api("/api/proposal", {
                      method: "POST",
                      body: JSON.stringify({
                        proposalId: proposal.id,
                        accept: true,
                        changes: hunks,
                        note: notes[proposal.id] ?? "",
                      }),
                    });
                    await onReviewed();
                  } catch (err) {
                    onError(err instanceof Error ? err.message : "Accept failed");
                  }
                }}
              >
                Accept onto role
              </button>
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={async () => {
                  try {
                    await api("/api/proposal", {
                      method: "POST",
                      body: JSON.stringify({
                        proposalId: proposal.id,
                        accept: false,
                        note: notes[proposal.id] ?? "",
                      }),
                    });
                    await onReviewed();
                  } catch (err) {
                    onError(err instanceof Error ? err.message : "Reject failed");
                  }
                }}
              >
                Reject proposal
              </button>
            </div>
          </article>
        );
      })}
    </section>
  );
}

export function JobRoleTools({
  branchId,
  parentId,
  branches,
  context,
  proposeHunks,
  busy,
  onChanged,
  onError,
}: {
  branchId: string;
  parentId: string | null;
  branches: BranchOption[];
  context: RoleContext;
  proposeHunks: ChangeHunk[];
  busy: boolean;
  onChanged: () => Promise<void>;
  onError: (message: string) => void;
}) {
  const parents = useMemo(
    () => branches.filter((b) => b.kind === "master" || isRoleKind(b.kind)),
    [branches],
  );
  const [parentDraft, setParentDraft] = useState(parentId ?? "");
  const [reason, setReason] = useState("This job edit should become the role default.");
  const [selected, setSelected] = useState<Record<string, boolean>>({});
  const [pullHunks, setPullHunks] = useState<PullHunk[] | null>(null);
  const hunks = pullHunks ?? context.pull?.hunks ?? [];

  const visibleHunks = proposeHunks.filter((h) => (h.before || h.after).trim());
  const chosen = visibleHunks.filter((h) => selected[h.id]);

  return (
    <>
      {context.pull?.status === "locked" && (
        <div className="notice is-warning" role="status">
          <span>sent version locked. Role {context.pull.roleName} moved on; this packet stays frozen.</span>
        </div>
      )}
      {context.pull?.status === "pull" && (
        <section className="layer">
          <div className="notice is-warning" role="status">
            <span>
              Role updated - pull changes from {context.pull.roleName}.
              {hunks.length === 0 ? " This job already matches the new role lines." : ""}
            </span>
          </div>
          {hunks.map((hunk) => (
            <article key={hunk.id} className={`change-card ${hunk.accepted ? "" : "is-rejected"}`}>
              <div className="diff-hunk-head">
                <span className="diff-hunk-title">
                  {hunk.kind}
                  {hunk.conflict ? " · conflict" : ""}
                </span>
              </div>
              {hunk.conflict ? (
                <div className="conflict-grid">
                  <pre className="side-pane">{hunk.roleOld || "(empty)"}</pre>
                  <pre className="side-pane">{hunk.roleNew || "(empty)"}</pre>
                  <pre className="side-pane">{hunk.jobLine || "(not on this job)"}</pre>
                </div>
              ) : (
                <>
                  {hunk.roleOld && (
                    <div className="diff-line is-del">
                      <span className="diff-sigil">-</span>
                      <span className="diff-text">{hunk.roleOld}</span>
                    </div>
                  )}
                  {hunk.roleNew && (
                    <div className="diff-line is-add">
                      <span className="diff-sigil">+</span>
                      <span className="diff-text">{hunk.roleNew}</span>
                    </div>
                  )}
                </>
              )}
              {hunk.conflict && <p className="helper-text">Role old · role new · job, side by side.</p>}
              <div className="change-actions">
                <button
                  type="button"
                  className="btn btn-secondary btn-compact"
                  onClick={() => setPullHunks(hunks.map((h) => (h.id === hunk.id ? { ...h, accepted: true } : h)))}
                >
                  Accept hunk
                </button>
                <button
                  type="button"
                  className="btn btn-danger btn-compact"
                  onClick={() => setPullHunks(hunks.map((h) => (h.id === hunk.id ? { ...h, accepted: false } : h)))}
                >
                  Keep job hunk
                </button>
              </div>
            </article>
          ))}
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={async () => {
              try {
                await api("/api/pull", { method: "POST", body: JSON.stringify({ branchId, hunks }) });
                setPullHunks(null);
                await onChanged();
              } catch (err) {
                onError(err instanceof Error ? err.message : "Pull failed");
              }
            }}
          >
            {hunks.length === 0 ? "Mark role update reviewed" : "Apply accepted role hunks"}
          </button>
        </section>
      )}

      <section className="layer">
        <div className="section-head">
          <div>
            <span className="label">Role parent</span>
            <h2 className="section-title">Reparent and propose</h2>
          </div>
        </div>
        <div className="field-row">
          <div className="field-group">
            <label className="label" htmlFor="reparent-parent">
              Parent branch
            </label>
            <select id="reparent-parent" className="select" value={parentDraft} onChange={(e) => setParentDraft(e.target.value)}>
              {parents.map((parent) => (
                <option key={parent.id} value={parent.id}>
                  {parent.name}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={busy || !parentDraft}
            onClick={async () => {
              try {
                await api("/api/reparent", {
                  method: "POST",
                  body: JSON.stringify({ branchId, parentBranchId: parentDraft }),
                });
                await onChanged();
              } catch (err) {
                onError(err instanceof Error ? err.message : "Reparent failed");
              }
            }}
          >
            Reparent job
          </button>
        </div>
        {context.roleBranchId ? (
          <>
            <p className="helper-text">Propose selected job-versus-role lines up to {context.roleName}.</p>
            {visibleHunks.map((hunk) => (
              <label key={hunk.id} className="propose-row">
                <input
                  type="checkbox"
                  checked={Boolean(selected[hunk.id])}
                  onChange={(e) => setSelected((prev) => ({ ...prev, [hunk.id]: e.target.checked }))}
                />
                <span className="mono">
                  {hunk.kind === "added"
                    ? `(added) ${hunk.after}`
                    : hunk.kind === "removed"
                      ? `${hunk.before} (removed)`
                      : `${hunk.before} → ${hunk.after}`}
                </span>
              </label>
            ))}
            <div className="field-group">
              <label className="label" htmlFor="propose-reason">
                Reason
              </label>
              <input id="propose-reason" className="input" value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || chosen.length === 0}
              onClick={async () => {
                try {
                  await api("/api/propose", {
                    method: "POST",
                    body: JSON.stringify({
                      branchId,
                      reason,
                      hunks: chosen.map((h) => ({ ...h, accepted: true })),
                    }),
                  });
                  await onChanged();
                } catch (err) {
                  onError(err instanceof Error ? err.message : "Propose failed");
                }
              }}
            >
              Propose to role
            </button>
          </>
        ) : (
          <p className="helper-text">This job is still parented to master. Reparent it under a role to propose changes up.</p>
        )}
      </section>
    </>
  );
}

export function ProposeCommitButton({
  branchId,
  commitId,
  enabled,
  busy,
  onChanged,
  onError,
}: {
  branchId: string;
  commitId: string;
  enabled: boolean;
  busy: boolean;
  onChanged: () => Promise<void>;
  onError: (message: string) => void;
}) {
  if (!enabled) return null;
  return (
    <button
      type="button"
      className="btn btn-ghost btn-compact"
      disabled={busy}
      onClick={async () => {
        try {
          await api("/api/propose", {
            method: "POST",
            body: JSON.stringify({
              branchId,
              commitId,
              reason: "Proposed from this job commit.",
            }),
          });
          await onChanged();
        } catch (err) {
          onError(err instanceof Error ? err.message : "Propose failed");
        }
      }}
    >
      Propose to role
    </button>
  );
}
