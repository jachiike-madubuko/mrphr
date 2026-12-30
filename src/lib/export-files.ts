import { Document, Packer, Paragraph, TextRun } from "docx";
import PDFDocument from "pdfkit";
import { parseResume } from "./parse-resume";

export function stripExportMarkdown(markdown: string): string {
  let text = markdown.replace(/\r\n/g, "\n");
  let previous = "";
  while (text !== previous) {
    previous = text;
    text = text.replace(/(?:\n|\r)*\s*<!--[\s\S]*?-->\s*$/g, "");
    text = text.replace(/(?:\n|\r)*\s*<!--[\s\S]*$/g, "");
  }
  return `${text.replace(/<!--[\s\S]*?-->/g, "").trimEnd()}\n`;
}

function plainLines(markdown: string): string[] {
  return stripExportMarkdown(markdown)
    .split("\n")
    .map((line) => line.replace(/^#+\s*/, "").replace(/\*\*/g, "").replace(/^_|_$/g, "").replace(/^[-*•]\s+/, "• "));
}

export function exportMarkdown(markdown: string): Buffer {
  return Buffer.from(stripExportMarkdown(markdown), "utf8");
}

export async function exportDocx(markdown: string): Promise<Buffer> {
  const parsed = parseResume(stripExportMarkdown(markdown));
  const children: Paragraph[] = [];
  children.push(new Paragraph({ children: [new TextRun({ text: parsed.name || "Jachiike Madubuko", bold: true, size: 32 })] }));
  children.push(new Paragraph({ children: [new TextRun({ text: parsed.contact || "Bozeman, MT · [phone] · [email]", size: 20 })] }));
  if (parsed.summary) {
    children.push(new Paragraph({ children: [new TextRun({ text: "SUMMARY", bold: true, size: 22 })], spacing: { before: 200 } }));
    children.push(new Paragraph({ children: [new TextRun({ text: parsed.summary, size: 20 })] }));
  }
  if (parsed.skills.length) {
    children.push(new Paragraph({ children: [new TextRun({ text: "SKILLS", bold: true, size: 22 })], spacing: { before: 200 } }));
    for (const skill of parsed.skills) {
      children.push(new Paragraph({ children: [new TextRun({ text: skill, size: 20 })] }));
    }
  }
  children.push(new Paragraph({ children: [new TextRun({ text: "EXPERIENCE", bold: true, size: 22 })], spacing: { before: 200 } }));
  for (const job of parsed.jobs) {
    children.push(
      new Paragraph({
        children: [new TextRun({ text: `${job.title} | ${job.companyLine} | ${job.dates}`, bold: true, size: 20 })],
        spacing: { before: 120 },
      }),
    );
    if (job.note) children.push(new Paragraph({ children: [new TextRun({ text: job.note, italics: true, size: 18 })] }));
    for (const bullet of job.bullets) {
      children.push(new Paragraph({ children: [new TextRun({ text: `• ${bullet}`, size: 20 })] }));
    }
  }
  if (parsed.education.length) {
    children.push(new Paragraph({ children: [new TextRun({ text: "EDUCATION", bold: true, size: 22 })], spacing: { before: 200 } }));
    for (const e of parsed.education) children.push(new Paragraph({ children: [new TextRun({ text: e, size: 20 })] }));
  }
  const doc = new Document({
    sections: [{ properties: { page: { margin: { top: 720, bottom: 720, left: 720, right: 720 } } }, children }],
  });
  return Packer.toBuffer(doc);
}

export async function exportPdf(markdown: string): Promise<Buffer> {
  const lines = plainLines(markdown).filter((l, i, arr) => !(l === "" && arr[i - 1] === ""));
  const doc = new PDFDocument({ size: "LETTER", margin: 48 });
  const chunks: Buffer[] = [];
  doc.on("data", (c) => chunks.push(c as Buffer));
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });

  const pageBottom = 744;
  let fontSize = 10;
  const tryLayout = (size: number) => {
    doc.font("Times-Roman").fontSize(size);
    let y = 48;
    for (const line of lines) {
      const h = doc.heightOfString(line || " ", { width: 516 });
      y += h + 2;
    }
    return y <= pageBottom;
  };
  while (fontSize > 8 && !tryLayout(fontSize)) fontSize -= 0.5;

  doc.font("Times-Roman").fontSize(fontSize);
  for (const line of lines) {
    if (doc.y > pageBottom) doc.addPage();
    const isName = line === "Jachiike Madubuko";
    const isHead = /^(SUMMARY|PROFILE|SKILLS|EXPERIENCE|EDUCATION|TRAINING|PROJECTS)$/i.test(line);
    if (isName) doc.font("Times-Bold").fontSize(fontSize + 6);
    else if (isHead) doc.font("Times-Bold").fontSize(fontSize + 1);
    else doc.font("Times-Roman").fontSize(fontSize);
    doc.text(line || " ", { width: 516 });
    doc.moveDown(0.15);
  }
  doc.end();
  return done;
}
