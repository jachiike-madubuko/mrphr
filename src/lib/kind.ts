export function isRoleKind(kind: string): boolean {
  return kind === "general" || kind === "role";
}

export function kindLabel(kind: string): string {
  if (kind === "master") return "Master";
  if (isRoleKind(kind)) return "Role";
  if (kind === "job") return "Job";
  return kind;
}

export function asStoredKind(kind: string): "master" | "job" | "general" {
  if (kind === "master") return "master";
  if (isRoleKind(kind)) return "general";
  return "job";
}
