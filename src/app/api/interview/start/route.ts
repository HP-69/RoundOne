import { enforceRateLimit } from "@/server/http/rateLimit";
import { parseBody, respond } from "@/server/http/respond";
import { startInterview } from "@/features/interview/server/service";
import { startRequestSchema } from "@/features/interview/schemas";

import { visitorId } from "@/server/http/visitor";

export function POST(request: Request) {
  return respond(async () => {
    const input = await parseBody(request, startRequestSchema);
    await enforceRateLimit("start");
    return startInterview(input, await visitorId());
  });
}
