"use client";

import { useMemo } from "react";
import { isRoleKind, kindLabel } from "@/lib/kind";
import { isApplicationStage, stageLabel, type ApplicationStage } from "@/lib/stages";

export type GraphBranch = {
  id: string;
  name: string;
  kind: string;
  parent_id: string | null;
  company: string | null;
  role: string | null;
  job_title: string | null;
  application_stage: ApplicationStage;
  commitCount: number;
};

const NODE_W = 260;
const NODE_H = 132;
const COL_GAP = 96;
const ROW_GAP = 28;
const PAD_X = 36;
const PAD_Y = 32;

type Placed = GraphBranch & { x: number; y: number; depth: number };

function stageOf(branch: GraphBranch): ApplicationStage {
  return isApplicationStage(branch.application_stage) ? branch.application_stage : "saved";
}

function kindTone(kind: string): "master" | "role" | "job" {
  if (kind === "master") return "master";
  if (isRoleKind(kind)) return "role";
  return "job";
}

function layoutBranches(branches: GraphBranch[]): { nodes: Placed[]; width: number; height: number } {
  const byId = new Map(branches.map((branch) => [branch.id, branch]));
  const children = new Map<string | null, GraphBranch[]>();
  for (const branch of branches) {
    const parentId = branch.parent_id && byId.has(branch.parent_id) ? branch.parent_id : null;
    const list = children.get(parentId) ?? [];
    list.push(branch);
    children.set(parentId, list);
  }
  for (const list of children.values()) {
    list.sort((a, b) => {
      const rank = (kind: string) => (kind === "master" ? 0 : isRoleKind(kind) ? 1 : 2);
      return rank(a.kind) - rank(b.kind) || a.name.localeCompare(b.name);
    });
  }

  const ordered: GraphBranch[] = [];
  const seen = new Set<string>();
  const walk = (id: string | null) => {
    for (const child of children.get(id) ?? []) {
      if (seen.has(child.id)) continue;
      seen.add(child.id);
      ordered.push(child);
      walk(child.id);
    }
  };
  walk(null);
  for (const branch of branches) {
    if (!seen.has(branch.id)) ordered.push(branch);
  }

  const depthOf = (id: string, guard = 0): number => {
    if (guard > 8) return 0;
    const node = byId.get(id);
    if (!node?.parent_id || !byId.has(node.parent_id)) return 0;
    return 1 + depthOf(node.parent_id, guard + 1);
  };

  const rowByDepth = new Map<number, number>();
  const nodes = ordered.map((branch) => {
    const depth = depthOf(branch.id);
    const row = rowByDepth.get(depth) ?? 0;
    rowByDepth.set(depth, row + 1);
    return {
      ...branch,
      depth,
      x: PAD_X + depth * (NODE_W + COL_GAP),
      y: PAD_Y + row * (NODE_H + ROW_GAP),
    };
  });

  const maxDepth = Math.max(0, ...nodes.map((node) => node.depth));
  const maxRows = Math.max(1, ...rowByDepth.values());
  return {
    nodes,
    width: PAD_X * 2 + (maxDepth + 1) * NODE_W + maxDepth * COL_GAP,
    height: PAD_Y * 2 + maxRows * NODE_H + Math.max(0, maxRows - 1) * ROW_GAP,
  };
}

function subtitle(branch: GraphBranch): string {
  if (branch.kind === "master") return "Fact source";
  if (isRoleKind(branch.kind)) return branch.role ?? "Role branch";
  return branch.job_title ?? branch.company ?? branch.role ?? "Job branch";
}

export function BranchGraph({
  branches,
  activeId,
  onSelect,
}: {
  branches: GraphBranch[];
  activeId: string | null;
  onSelect: (id: string) => void;
}) {
  const layout = useMemo(() => layoutBranches(branches), [branches]);
  const byId = useMemo(() => new Map(layout.nodes.map((node) => [node.id, node])), [layout.nodes]);

  return (
    <div className="graph-scroll">
      <div className="graph-canvas" style={{ width: layout.width, height: layout.height }} aria-label="Resume branch tree">
        <svg className="graph-wires" width={layout.width} height={layout.height} aria-hidden="true">
          {layout.nodes.map((node) => {
            const parent = node.parent_id ? byId.get(node.parent_id) : undefined;
            if (!parent) return null;
            const x1 = parent.x + NODE_W;
            const y1 = parent.y + NODE_H / 2;
            const x2 = node.x;
            const y2 = node.y + NODE_H / 2;
            const bend = Math.max(36, (x2 - x1) / 2);
            return (
              <path
                key={`wire-${node.id}`}
                className={`graph-wire is-${kindTone(node.kind)} ${node.id === activeId || parent.id === activeId ? "is-active" : ""}`}
                d={`M ${x1} ${y1} C ${x1 + bend} ${y1}, ${x2 - bend} ${y2}, ${x2} ${y2}`}
                fill="none"
              />
            );
          })}
        </svg>
        {layout.nodes.map((node) => {
          const tone = kindTone(node.kind);
          const active = node.id === activeId;
          const hasParent = Boolean(node.parent_id && byId.has(node.parent_id));
          const hasChild = layout.nodes.some((child) => child.parent_id === node.id);
          return (
            <button
              key={node.id}
              type="button"
              className={`graph-node is-${tone} ${active ? "is-active" : ""}`}
              style={{ left: node.x, top: node.y, width: NODE_W, height: NODE_H }}
              onClick={() => onSelect(node.id)}
              aria-current={active ? "true" : undefined}
              aria-label={`Checkout ${node.name}`}
            >
              {hasParent && <span className={`graph-port is-in is-${tone}`} aria-hidden="true" />}
              {hasChild && <span className={`graph-port is-out is-${tone}`} aria-hidden="true" />}
              <span className="graph-node-head">
                <span className={`graph-dot is-${tone}`} aria-hidden="true" />
                <span className="graph-kind">{kindLabel(node.kind)}</span>
                {node.kind === "job" && <span className="graph-stage">{stageLabel(stageOf(node))}</span>}
              </span>
              <span className="graph-name">{node.name}</span>
              <span className="graph-meta">
                {subtitle(node)} · {node.commitCount} {node.commitCount === 1 ? "commit" : "commits"}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
