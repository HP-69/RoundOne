import { parseBody, respond } from "@/server/http/respond";
import { startInterview } from "@/features/interview/server/service";
import { startRequestSchema } from "@/features/interview/schemas";

export function POST(request: Request) {
  return respond(async () => startInterview(await parseBody(request, startRequestSchema)));
}
