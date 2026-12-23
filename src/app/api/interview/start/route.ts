import { parseBody, respond } from "@/server/http/respond";
import { startInterview } from "@/features/interview/server/service";
import { startRequestSchema } from "@/features/interview/schemas";

import { visitorId } from "@/server/http/visitor";

export function POST(request: Request) {
  return respond(async () => startInterview(await parseBody(request, startRequestSchema), await visitorId()));
}
