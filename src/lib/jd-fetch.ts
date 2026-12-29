import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const MAX_BYTES = 1_500_000;
const TIMEOUT_MS = 12_000;

function isPrivateIp(ip: string): boolean {
  if (ip === "127.0.0.1" || ip === "::1" || ip === "0.0.0.0") return true;
  if (ip.startsWith("10.") || ip.startsWith("192.168.") || ip.startsWith("169.254.")) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)) return true;
  if (ip.startsWith("fc") || ip.startsWith("fd") || ip.startsWith("fe80")) return true;
  return false;
}

async function assertPublicHost(hostname: string): Promise<void> {
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new Error("That host is not allowed.");
  }
  if (isIP(hostname) && isPrivateIp(hostname)) throw new Error("That host is not allowed.");
  const records = await lookup(hostname, { all: true });
  if (!records.length) throw new Error("Could not resolve that host.");
  for (const rec of records) {
    if (isPrivateIp(rec.address)) throw new Error("That host is not allowed.");
  }
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

export function extractReadableText(html: string): string {
  let s = html.replace(/<script[\s\S]*?<\/script>/gi, " ");
  s = s.replace(/<style[\s\S]*?<\/style>/gi, " ");
  s = s.replace(/<noscript[\s\S]*?<\/noscript>/gi, " ");
  s = s.replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr)[^>]*>/gi, "\n");
  s = s.replace(/<li[^>]*>/gi, "- ");
  s = s.replace(/<[^>]+>/g, " ");
  s = decodeEntities(s);
  s = s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ");
  return s.trim();
}

export async function fetchJobPosting(urlString: string): Promise<{ text: string; finalUrl: string }> {
  let current = urlString.trim();
  for (let hop = 0; hop < 5; hop++) {
    let url: URL;
    try {
      url = new URL(current);
    } catch {
      throw new Error("That URL is not valid.");
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error("Only http and https links are allowed.");
    }
    await assertPublicHost(url.hostname);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
    let res: Response;
    try {
      res = await fetch(url, {
        method: "GET",
        redirect: "manual",
        signal: ctrl.signal,
        headers: {
          "user-agent": "ResumeMorpher/1.0 (personal job-search tool)",
          accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
        },
      });
    } catch (error) {
      clearTimeout(timer);
      const message = error instanceof Error ? error.message : "fetch failed";
      throw new Error(`Could not fetch the posting (${message}). Paste the job text instead.`);
    }
    clearTimeout(timer);

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("The posting redirected without a Location header. Paste the job text instead.");
      current = new URL(loc, url).toString();
      continue;
    }
    if (res.status === 401 || res.status === 403 || res.status === 999) {
      throw new Error("The site blocked the fetch. Paste the job description text instead.");
    }
    if (!res.ok) {
      throw new Error(`The posting returned HTTP ${res.status}. Paste the job text instead.`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_BYTES) throw new Error("The page is too large. Paste the job text instead.");
    const ctype = res.headers.get("content-type") ?? "";
    const raw = buf.toString("utf8");
    const text = ctype.includes("html") || raw.includes("<html") ? extractReadableText(raw) : raw.trim();
    if (text.length < 80) {
      throw new Error("Could not extract readable job text from that page. Paste the job description instead.");
    }
    return { text: text.slice(0, 40_000), finalUrl: url.toString() };
  }
  throw new Error("Too many redirects. Paste the job text instead.");
}
