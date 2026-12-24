import { finishInterview } from "@/features/interview/server/grading";
import { enforceRateLimit } from "@/server/http/rateLimit";
import { respond } from "@/server/http/respond";
import { visitorId } from "@/server/http/visitor";

/** Ends the interview, scores it from the saved transcript and returns it with its report. Safe to repeat. */
export function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    await enforceRateLimit("turn");
    return finishInterview((await params).id, await visitorId());
  });
}
