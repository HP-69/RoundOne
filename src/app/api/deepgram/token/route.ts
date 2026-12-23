import { enforceRateLimit } from "@/server/http/rateLimit";
import { z } from "zod";
import { mintStreamingToken } from "@/server/speech/deepgram";
import { ApiError } from "@/server/http/apiError";
import { parseBody, respond } from "@/server/http/respond";
import { getSession } from "@/features/interview/server/service";

import { visitorId } from "@/server/http/visitor";

const tokenRequestSchema = z.object({ sessionId: z.string().min(1) });

/** Tokens are only issued for an interview that is still running. */
export function POST(request: Request) {
  return respond(async () => {
    const { sessionId } = await parseBody(request, tokenRequestSchema);
    const session = await getSession(sessionId, await visitorId());
    if (session?.status !== "IN_PROGRESS") throw new ApiError(404, "No interview in progress with that id");
    await enforceRateLimit("voice");
    return mintStreamingToken();
  });
}
