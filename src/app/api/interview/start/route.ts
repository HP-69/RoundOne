import { parseBody, respond } from "@/lib/errors";
import { startInterview } from "@/lib/interviewService";
import { startRequestSchema } from "@/lib/schemas";

export function POST(request: Request) {
  return respond(async () => startInterview(await parseBody(request, startRequestSchema)));
}
