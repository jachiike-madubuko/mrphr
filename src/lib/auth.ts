import { requireIdentity, type VerifiedIdentity } from "../../cursor/identity";

export async function requireViewer(request: Request): Promise<VerifiedIdentity | Response> {
  return requireIdentity(request);
}

export function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "cache-control": "private, no-store" },
  });
}

export function refuseCrossSite(request: Request): Response | null {
  if (request.method === "GET" || request.method === "HEAD") return null;
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return null;
  if (site) {
    return json({ error: "cross-site request blocked" }, 403);
  }
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") {
    return json({ error: "cross-site request blocked" }, 403);
  }
  return null;
}
