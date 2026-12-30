"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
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

const NODE_W = 248;
const NODE_H = 136;
const COL_GAP = 148;
const ROW_GAP = 64;
const STAGGER = 86;
const PAD_X = 44;
const PAD_Y = 40;
const MIN_CANVAS_H = 460;
const POS_KEY = "resume-morpher-graph-pos";

type Point = { x: number; y: number };
type Placed = GraphBranch & Point & { depth: number };
type Tone = "master" | "role" | "job";

function stageOf(branch: GraphBranch): ApplicationStage {
  return isApplicationStage(branch.application_stage) ? branch.application_stage : "saved";
}

function kindTone(kind: string): Tone {
  if (kind === "master") return "master";
  if (isRoleKind(kind)) return "role";
  return "job";
}

function tagText(branch: GraphBranch): string {
  if (branch.kind === "master") return "Master";
  if (isRoleKind(branch.kind)) return branch.role?.trim() || "Role";
  const company = branch.company?.trim();
  if (company) return company.length > 18 ? `${company.slice(0, 16)}…` : company;
  return "Job";
}

function subtitle(branch: GraphBranch): string {
  if (branch.kind === "master") return "Fact source";
  if (isRoleKind(branch.kind)) return branch.role ?? "Role branch";
  return branch.job_title ?? branch.company ?? branch.role ?? "Job branch";
}

function childrenOf(branches: GraphBranch[]): Map<string | null, GraphBranch[]> {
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
  return children;
}

function layoutBranches(branches: GraphBranch[]): { nodes: Placed[]; width: number; height: number } {
  const children = childrenOf(branches);
  const placed = new Map<string, Placed>();

  const place = (branch: GraphBranch, depth: number, top: number): number => {
    const x = PAD_X + depth * (NODE_W + COL_GAP);
    const kids = children.get(branch.id) ?? [];
    if (kids.length === 0) {
      placed.set(branch.id, { ...branch, depth, x, y: top });
      return top + NODE_H;
    }

    if (kids.length === 1) {
      const childAbove = depth % 2 === 1;
      const parentY = childAbove ? top + STAGGER : top;
      const childY = childAbove ? top : top + STAGGER;
      placed.set(branch.id, { ...branch, depth, x, y: parentY });
      const childBottom = place(kids[0], depth + 1, childY);
      return Math.max(parentY + NODE_H, childBottom);
    }

    let cursor = top;
    for (const kid of kids) {
      cursor = place(kid, depth + 1, cursor) + ROW_GAP;
    }
    const first = placed.get(kids[0].id);
    const last = placed.get(kids[kids.length - 1].id);
    const mid = first && last ? (first.y + last.y + NODE_H) / 2 : top + NODE_H / 2;
    placed.set(branch.id, { ...branch, depth, x, y: Math.max(PAD_Y, mid - NODE_H / 2) });
    return Math.max(cursor - ROW_GAP, top + NODE_H);
  };

  const roots = children.get(null) ?? [];
  let cursor = PAD_Y;
  for (const root of roots) {
    cursor = place(root, 0, cursor) + ROW_GAP;
  }
  for (const branch of branches) {
    if (!placed.has(branch.id)) {
      placed.set(branch.id, {
        ...branch,
        depth: 0,
        x: PAD_X,
        y: cursor,
      });
      cursor += NODE_H + ROW_GAP;
    }
  }

  const nodes = [...placed.values()];
  const minY = Math.min(...nodes.map((node) => node.y), PAD_Y);
  if (minY < PAD_Y) {
    const shift = PAD_Y - minY;
    for (const node of nodes) node.y += shift;
  }

  const maxX = Math.max(PAD_X + NODE_W, ...nodes.map((node) => node.x + NODE_W));
  const maxY = Math.max(MIN_CANVAS_H - PAD_Y, ...nodes.map((node) => node.y + NODE_H));
  return {
    nodes,
    width: maxX + PAD_X,
    height: Math.max(MIN_CANVAS_H, maxY + PAD_Y),
  };
}

function readSaved(): Record<string, Point> {
  if (typeof window === "undefined") return {};
  try {
    const raw = localStorage.getItem(POS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, Point>;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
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
  const [manual, setManual] = useState<Record<string, Point>>({});
  const drag = useRef<{
    id: string;
    pointerId: number;
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    moved: boolean;
  } | null>(null);
  const skipClick = useRef(false);

  useEffect(() => {
    setManual(readSaved());
  }, []);

  const nodes = useMemo(
    () =>
      layout.nodes.map((node) => {
        const saved = manual[node.id];
        return saved ? { ...node, x: saved.x, y: saved.y } : node;
      }),
    [layout.nodes, manual],
  );
  const byId = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const width = Math.max(layout.width, ...nodes.map((node) => node.x + NODE_W + PAD_X), 720);
  const height = Math.max(layout.height, ...nodes.map((node) => node.y + NODE_H + PAD_Y), MIN_CANVAS_H);

  const persist = (id: string, point: Point) => {
    setManual((prev) => {
      const next = { ...prev, [id]: point };
      try {
        localStorage.setItem(POS_KEY, JSON.stringify(next));
      } catch {
        // Private mode can block storage. The in-page layout still applies.
      }
      return next;
    });
  };

  const onPointerDown = (event: ReactPointerEvent<HTMLButtonElement>, node: Placed) => {
    if (event.button !== 0) return;
    drag.current = {
      id: node.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      origX: node.x,
      origY: node.y,
      moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const dx = event.clientX - current.startX;
    const dy = event.clientY - current.startY;
    if (!current.moved && Math.hypot(dx, dy) < 5) return;
    current.moved = true;
    const x = Math.max(16, current.origX + dx);
    const y = Math.max(16, current.origY + dy);
    setManual((prev) => ({ ...prev, [current.id]: { x, y } }));
  };

  const onPointerUp = (event: ReactPointerEvent<HTMLButtonElement>, node: Placed) => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    if (current.moved) {
      skipClick.current = true;
      const x = Math.max(16, current.origX + (event.clientX - current.startX));
      const y = Math.max(16, current.origY + (event.clientY - current.startY));
      persist(node.id, { x, y });
    }
    drag.current = null;
  };

  return (
    <div className="graph-scroll">
      <div className="graph-canvas" style={{ width, height }} aria-label="Resume branch tree">
        <svg className="graph-wires" width={width} height={height} aria-hidden="true">
          {nodes.map((node) => {
            const parent = node.parent_id ? byId.get(node.parent_id) : undefined;
            if (!parent) return null;
            const x1 = parent.x + NODE_W;
            const y1 = parent.y + NODE_H / 2;
            const x2 = node.x;
            const y2 = node.y + NODE_H / 2;
            const bend = Math.max(48, Math.abs(x2 - x1) / 2);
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
        {nodes.map((node) => {
          const tone = kindTone(node.kind);
          const active = node.id === activeId;
          const hasParent = Boolean(node.parent_id && byId.has(node.parent_id));
          const hasChild = nodes.some((child) => child.parent_id === node.id);
          return (
            <button
              key={node.id}
              type="button"
              className={`graph-node is-${tone} ${active ? "is-active" : ""}`}
              style={{ left: node.x, top: node.y, width: NODE_W, height: NODE_H }}
              onPointerDown={(event) => onPointerDown(event, node)}
              onPointerMove={onPointerMove}
              onPointerUp={(event) => onPointerUp(event, node)}
              onClick={() => {
                if (skipClick.current) {
                  skipClick.current = false;
                  return;
                }
                onSelect(node.id);
              }}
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
              <span className={`graph-name-tag is-${tone}`}>{tagText(node)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
