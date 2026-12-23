import { extractText, getDocumentProxy } from "unpdf";
import { MAX_CONTEXT_CHARS } from "@/features/position/schemas";
import { ApiError } from "@/server/http/apiError";

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
const MAX_PAGES = 15;

/** Reads the text of an uploaded resume. The file is parsed in memory and never stored. */
export async function extractDocumentText(file: File): Promise<string> {
  if (file.size > MAX_UPLOAD_BYTES)
    throw new ApiError(413, "That file is over 4 MB. Upload a smaller one, or paste the text.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const text = isPdf(bytes) ? await readPdf(bytes) : readPlainText(file.name, bytes);
  const tidy = text
    .replace(/\u0000/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  if (!tidy) throw new ApiError(422, "We found no text in that file. If it's a scan, paste the text instead.");
  return tidy.slice(0, MAX_CONTEXT_CHARS);
}

/** Decided by content, because the name and MIME type are whatever the client says. */
const isPdf = (bytes: Uint8Array) => new TextDecoder("latin1").decode(bytes.subarray(0, 5)) === "%PDF-";

async function readPdf(bytes: Uint8Array): Promise<string> {
  try {
    const pdf = await getDocumentProxy(bytes);
    if (pdf.numPages > MAX_PAGES)
      throw new ApiError(422, `That PDF has ${pdf.numPages} pages. Upload one with ${MAX_PAGES} or fewer.`);
    const { text } = await extractText(pdf, { mergePages: false });
    return text.join("\n");
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(422, "We couldn't read that PDF. It may be damaged or password protected.");
  }
}

function readPlainText(name: string, bytes: Uint8Array): string {
  if (!/\.(txt|md)$/i.test(name)) throw new ApiError(415, "Upload a PDF, TXT or MD file.");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ApiError(415, "That file isn't plain text.");
  }
}
