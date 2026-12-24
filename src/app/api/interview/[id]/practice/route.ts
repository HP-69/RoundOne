import { after } from "next/server";
import { enforceRateLimit } from "@/server/http/rateLimit";
import { practiseAgain, prepareNextQuestion } from "@/features/interview/server/service";
import { respond } from "@/server/http/respond";
import { visitorId } from "@/server/http/visitor";

export function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    await enforceRateLimit("start");
    const visitor = await visitorId();
    const session = await practiseAgain((await params).id, visitor);
    after(() => prepareNextQuestion(session.id, visitor));
    return session;
  });
}
