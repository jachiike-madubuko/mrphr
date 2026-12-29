import { json, refuseCrossSite, requireViewer } from "@/lib/auth";
import { fetchJobPosting } from "@/lib/jd-fetch";
import { guessCompanyRole } from "@/lib/morph-local";
import { ensureSeeded, saveJobPosting } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  await ensureSeeded();
  const body = (await request.json().catch(() => null)) as { url?: string } | null;
  const url = body?.url?.trim() ?? "";
  if (!url) return json({ error: "Paste a job URL." }, 400);
  if (url.length > 2000) return json({ error: "URL is too long." }, 400);
  try {
    const result = await fetchJobPosting(url);
    const guessed = guessCompanyRole(result.text);
    const postingId = await saveJobPosting({
      url,
      company: guessed.company,
      title: guessed.role,
      rawText: result.text,
    });
    return json({ ...result, postingId });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : "Fetch failed. Paste the job text instead." }, 422);
  }
}
