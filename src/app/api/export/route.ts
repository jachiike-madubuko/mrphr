import { refuseCrossSite, requireViewer } from "@/lib/auth";
import { runCritic } from "@/lib/critic";
import { exportDocx, exportMarkdown, exportPdf } from "@/lib/export-files";
import { confirmedNumbersMarkdown, getBranch, headCommit, masterContent } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const identity = await requireViewer(request);
  if (identity instanceof Response) return identity;
  const url = new URL(request.url);
  const branchId = url.searchParams.get("branchId") ?? "";
  const format = (url.searchParams.get("format") ?? "md").toLowerCase();
  const branch = await getBranch(branchId);
  if (!branch) return Response.json({ error: "Branch not found" }, { status: 404 });
  const head = await headCommit(branch.id);
  if (!head) return Response.json({ error: "No content" }, { status: 400 });
  const master = await masterContent();
  const posting = branch.jd_text ?? master;
  const critic = runCritic(head.content, posting, master, await confirmedNumbersMarkdown());

  const slug = branch.name.replace(/[^\w.-]+/g, "_");
  if (format === "pdf") {
    const buf = await exportPdf(head.content);
    return new Response(new Uint8Array(buf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="${slug}.pdf"`,
        "cache-control": "private, no-store",
        "x-critic-approved": critic.approved ? "1" : "0",
      },
    });
  }
  if (format === "docx") {
    const buf = await exportDocx(head.content);
    return new Response(new Uint8Array(buf), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "content-disposition": `attachment; filename="${slug}.docx"`,
        "cache-control": "private, no-store",
        "x-critic-approved": critic.approved ? "1" : "0",
      },
    });
  }
  const buf = exportMarkdown(head.content);
  return new Response(new Uint8Array(buf), {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="${slug}.md"`,
      "cache-control": "private, no-store",
      "x-critic-approved": critic.approved ? "1" : "0",
    },
  });
}

export async function POST(request: Request) {
  const blocked = refuseCrossSite(request);
  if (blocked) return blocked;
  return GET(request);
}
