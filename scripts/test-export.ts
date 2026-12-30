import { exportMarkdown, stripExportMarkdown } from "../src/lib/export-files";

const sample = `# Jachiike Madubuko
Bozeman, MT

## Education
High School Diploma

<!--
GAPS AND BLANKS (internal, not part of the résumé)
- Gaps: night audit
-->
`;

const cleaned = stripExportMarkdown(sample);
if (cleaned.includes("<!--") || cleaned.includes("GAPS AND BLANKS")) {
  throw new Error("trailing HTML comment survived export strip");
}
if (!cleaned.includes("High School Diploma")) {
  throw new Error("export strip removed resume content");
}
const buf = exportMarkdown(sample).toString("utf8");
if (buf.includes("<!--")) throw new Error("markdown export still contains an HTML comment");
console.log("export strip ok");
