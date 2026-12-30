import { cx } from "./cx";
import type { ApplicationStage } from "@/lib/stages";

export type StatusDotTone = ApplicationStage | "pass" | "hold" | "ready" | "off";

function toneClass(tone: StatusDotTone): string {
  switch (tone) {
    case "saved":
      return "dot-saved";
    case "packet_ready":
      return "dot-packet";
    case "applied":
      return "dot-applied";
    case "interview":
      return "dot-interview";
    case "offer":
      return "dot-offer";
    case "closed":
      return "dot-closed";
    case "pass":
    case "ready":
      return "dot-applied";
    case "hold":
      return "dot-hold";
    case "off":
      return "dot-saved";
    default: {
      const exhaustive: never = tone;
      return exhaustive;
    }
  }
}

export function StatusDot({ tone, label }: { tone: StatusDotTone; label: string }) {
  return (
    <span className="status-dot-wrap">
      <span className={cx("status-dot", toneClass(tone))} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
