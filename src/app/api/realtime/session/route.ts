import { connectLiveCall } from "@/features/interview/server/liveCalls";
import { liveCallRequestSchema } from "@/features/interview/schemas";
import { enforceRateLimit } from "@/server/http/rateLimit";
import { parseBody, respond } from "@/server/http/respond";
import { visitorId } from "@/server/http/visitor";

/** The sideband uses Node sockets. */
export const runtime = "nodejs";

/** Swaps the browser's WebRTC offer for the voice model's answer. No key, short-lived or not, goes to the browser. */
export function POST(request: Request) {
  return respond(async () => {
    const input = await parseBody(request, liveCallRequestSchema);
    await enforceRateLimit("realtime");
    return connectLiveCall(input, await visitorId());
  });
}
