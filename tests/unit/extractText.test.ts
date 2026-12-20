import { describe, expect, it } from "vitest";
import { extractDocumentText, MAX_UPLOAD_BYTES } from "@/features/position/server/extractText";

function pdfWith(text: string): string {
  const stream = `BT /F1 12 Tf 72 720 Td (${text}) Tj ET`;
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let body = "%PDF-1.4\n";
  const offsets = objects.map((object, i) => {
    const at = body.length;
    body += `${i + 1} 0 obj\n${object}\nendobj\n`;
    return at;
  });
  const xref = body.length;
  const rows = offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("");
  return `${body}xref\n0 6\n0000000000 65535 f \n${rows}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
}

describe("resume text extraction", () => {
  it("reads a PDF, whatever it is called", async () => {
    await expect(extractDocumentText(new File([pdfWith("Built ledgers in Go")], "cv.docx"))).resolves.toBe(
      "Built ledgers in Go",
    );
  });
  it("tidies plain text", async () => {
    await expect(extractDocumentText(new File(["  Go   dev \n\n\n\n Kafka "], "cv.txt"))).resolves.toBe(
      "Go dev\n\nKafka",
    );
  });
  it.each([
    [new File(["PK\u0003"], "cv.docx"), 415],
    [new File([new Uint8Array([0xff, 0xfe, 0x00])], "cv.txt"), 415],
    [new File(["%PDF-1.4 broken"], "cv.pdf"), 422],
    [new File(["   "], "cv.md"), 422],
    [new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], "cv.txt"), 413],
  ])("rejects %o with %i", async (file, status) => {
    await expect(extractDocumentText(file)).rejects.toMatchObject({ status });
  });
});
