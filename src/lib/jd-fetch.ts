import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP } from "node:net";

const MAX_BYTES = 1_500_000;
const TIMEOUT_MS = 12_000;

type ResolvedAddress = { address: string; family: 4 | 6 };

function normalizeHost(hostname: string): string {
  const trimmed = hostname.trim().toLowerCase();
  if (trimmed.startsWith("[") && trimmed.endsWith("]")) return trimmed.slice(1, -1);
  return trimmed;
}

function parseIpv4(ip: string): number[] | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => Number(part));
  if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return null;
  return octets;
}

function expandIpv6(ip: string): number[] | null {
  const raw = ip.split("%")[0] ?? ip;
  if (raw.includes(".")) {
    const lastColon = raw.lastIndexOf(":");
    if (lastColon < 0) return null;
    const v4 = parseIpv4(raw.slice(lastColon + 1));
    if (!v4) return null;
    const head = `${raw.slice(0, lastColon)}:${((v4[0] << 8) | v4[1]).toString(16)}:${((v4[2] << 8) | v4[3]).toString(16)}`;
    return expandIpv6(head);
  }
  const halves = raw.split("::");
  if (halves.length > 2) return null;
  const parseHalf = (half: string): number[] | null => {
    if (!half) return [];
    const parts = half.split(":");
    const out: number[] = [];
    for (const part of parts) {
      if (!/^[0-9a-f]{1,4}$/.test(part)) return null;
      out.push(parseInt(part, 16));
    }
    return out;
  };
  const left = parseHalf(halves[0] ?? "");
  const right = halves.length === 2 ? parseHalf(halves[1] ?? "") : [];
  if (!left || !right) return null;
  if (halves.length === 1) return left.length === 8 ? left : null;
  const fill = 8 - left.length - right.length;
  if (fill < 0) return null;
  return [...left, ...Array(fill).fill(0), ...right];
}

function ipv4FromMapped(hextets: number[]): number[] | null {
  const mapped =
    hextets[0] === 0 &&
    hextets[1] === 0 &&
    hextets[2] === 0 &&
    hextets[3] === 0 &&
    hextets[4] === 0 &&
    (hextets[5] === 0xffff || hextets[5] === 0);
  if (!mapped) return null;
  if (hextets[5] === 0 && hextets[6] === 0 && (hextets[7] === 0 || hextets[7] === 1)) return null;
  return [(hextets[6] >> 8) & 255, hextets[6] & 255, (hextets[7] >> 8) & 255, hextets[7] & 255];
}

function isBlockedIpv4(octets: number[]): boolean {
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  if (a >= 224) return true;
  return false;
}

export function isBlockedAddress(ip: string): boolean {
  const value = normalizeHost(ip);
  const v4 = parseIpv4(value);
  if (v4) return isBlockedIpv4(v4);
  const hextets = expandIpv6(value);
  if (!hextets) return true;
  const mapped = ipv4FromMapped(hextets);
  if (mapped) return isBlockedIpv4(mapped);
  if (hextets.every((part) => part === 0)) return true;
  if (hextets.slice(0, 7).every((part) => part === 0) && hextets[7] === 1) return true;
  if ((hextets[0] & 0xfe00) === 0xfc00) return true;
  if ((hextets[0] & 0xffc0) === 0xfe80) return true;
  if ((hextets[0] & 0xff00) === 0xff00) return true;
  if (hextets[0] === 0x2001 && hextets[1] === 0xdb8) return true;
  return false;
}

function hostnameBlocked(hostname: string): boolean {
  const host = normalizeHost(hostname);
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host === "metadata.google.internal" ||
    host === "metadata" ||
    host === "instance-data"
  );
}

async function resolvePublicAddresses(hostname: string): Promise<ResolvedAddress[]> {
  const host = normalizeHost(hostname);
  if (!host || hostnameBlocked(host)) throw new Error("That host is not allowed.");
  if (isIP(host)) {
    if (isBlockedAddress(host)) throw new Error("That host is not allowed.");
    return [{ address: host, family: isIP(host) === 6 ? 6 : 4 }];
  }
  const records = await lookup(host, { all: true, verbatim: true });
  if (!records.length) throw new Error("Could not resolve that host.");
  const resolved: ResolvedAddress[] = [];
  for (const rec of records) {
    if (isBlockedAddress(rec.address)) throw new Error("That host is not allowed.");
    resolved.push({ address: rec.address, family: rec.family === 6 ? 6 : 4 });
  }
  return resolved;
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

type FetchResult = {
  status: number;
  location: string | null;
  contentType: string;
  body: Buffer;
};

function requestPinned(url: URL, pinned: ResolvedAddress): Promise<FetchResult> {
  const lib = url.protocol === "https:" ? https : http;
  const port = url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80;
  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: normalizeHost(url.hostname),
        servername: normalizeHost(url.hostname),
        port,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: {
          host: url.host,
          "user-agent": "ResumeMorpher/1.0 (personal job-search tool)",
          accept: "text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8",
        },
        lookup: (_hostname, options, callback) => {
          if (options.all) {
            callback(null, [{ address: pinned.address, family: pinned.family }]);
            return;
          }
          callback(null, pinned.address, pinned.family);
        },
      },
      (res) => {
        const chunks: Buffer[] = [];
        let size = 0;
        res.on("data", (chunk: Buffer) => {
          size += chunk.length;
          if (size > MAX_BYTES) {
            req.destroy();
            reject(new Error("The page is too large. Paste the job text instead."));
            return;
          }
          chunks.push(chunk);
        });
        res.on("end", () => {
          resolve({
            status: res.statusCode ?? 0,
            location: typeof res.headers.location === "string" ? res.headers.location : null,
            contentType: typeof res.headers["content-type"] === "string" ? res.headers["content-type"] : "",
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    req.setTimeout(TIMEOUT_MS, () => {
      req.destroy();
      reject(new Error("Could not fetch the posting (timed out). Paste the job text instead."));
    });
    req.on("error", (error) => {
      reject(new Error(`Could not fetch the posting (${error.message}). Paste the job text instead.`));
    });
    req.end();
  });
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
    if (url.username || url.password) {
      throw new Error("That URL is not allowed.");
    }
    const addresses = await resolvePublicAddresses(url.hostname);
    const pinned = addresses[0];
    if (!pinned) throw new Error("Could not resolve that host.");
    const res = await requestPinned(url, pinned);

    if ([301, 302, 303, 307, 308].includes(res.status)) {
      if (!res.location) throw new Error("The posting redirected without a Location header. Paste the job text instead.");
      current = new URL(res.location, url).toString();
      continue;
    }
    if (res.status === 401 || res.status === 403 || res.status === 999) {
      throw new Error("The site blocked the fetch. Paste the job description text instead.");
    }
    if (res.status < 200 || res.status >= 300) {
      throw new Error(`The posting returned HTTP ${res.status}. Paste the job text instead.`);
    }
    const raw = res.body.toString("utf8");
    const text = res.contentType.includes("html") || raw.includes("<html") ? extractReadableText(raw) : raw.trim();
    if (text.length < 80) {
      throw new Error("Could not extract readable job text from that page. Paste the job description instead.");
    }
    return { text: text.slice(0, 40_000), finalUrl: url.toString() };
  }
  throw new Error("Too many redirects. Paste the job text instead.");
}
