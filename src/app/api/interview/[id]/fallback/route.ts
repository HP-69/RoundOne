import { continueWithout } from "@/features/interview/server/grading";
import { fallbackRequestSchema } from "@/features/interview/schemas";
import { enforceRateLimit } from "@/server/http/rateLimit";
import { parseBody, respond } from "@/server/http/respond";
import { visitorId } from "@/server/http/visitor";

/** Moves a live interview to Deepgram or typing when the call can't go on. */
export function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const { transportMode } = await parseBody(request, fallbackRequestSchema);
    await enforceRateLimit("turn");
    return continueWithout((await params).id, await visitorId(), transportMode);
  });
}
