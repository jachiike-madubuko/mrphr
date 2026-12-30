export const APPLICATION_STAGES = ["saved", "packet_ready", "applied", "interview", "offer", "closed"] as const;

export type ApplicationStage = (typeof APPLICATION_STAGES)[number];

export function isApplicationStage(value: string): value is ApplicationStage {
  return (APPLICATION_STAGES as readonly string[]).includes(value);
}

export function stageLabel(stage: ApplicationStage): string {
  switch (stage) {
    case "saved":
      return "saved";
    case "packet_ready":
      return "packet ready";
    case "applied":
      return "applied";
    case "interview":
      return "interview";
    case "offer":
      return "offer";
    case "closed":
      return "closed";
    default: {
      const exhaustive: never = stage;
      return exhaustive;
    }
  }
}

export function stageTagClass(stage: ApplicationStage): string {
  switch (stage) {
    case "saved":
      return "tag-stage-saved";
    case "packet_ready":
      return "tag-stage-packet";
    case "applied":
      return "tag-stage-applied";
    case "interview":
      return "tag-stage-interview";
    case "offer":
      return "tag-stage-offer";
    case "closed":
      return "tag-stage-closed";
    default: {
      const exhaustive: never = stage;
      return exhaustive;
    }
  }
}
