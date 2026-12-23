import { enforceRateLimit } from "@/server/http/rateLimit";
import { extractDocumentText, MAX_UPLOAD_BYTES } from "@/features/position/server/extractText";
import { ApiError } from "@/server/http/apiError";
import { respond } from "@/server/http/respond";

const MULTIPART_OVERHEAD = 10_000;

export function POST(request: Request) {
  return respond(async () => {
    // Checked before the body is read into memory.
    if (Number(request.headers.get("content-length")) > MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD) {
      throw new ApiError(413, "That file is over 4 MB. Upload a smaller one, or paste the text.");
    }
    await enforceRateLimit("upload");
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "No file was uploaded");
    return { text: await extractDocumentText(file) };
  });
}
