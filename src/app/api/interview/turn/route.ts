import { after } from "next/server";
import { enforceRateLimit } from "@/server/http/rateLimit";
import { parseBody, respond } from "@/server/http/respond";
import { prepareNextQuestion, takeTurn } from "@/features/interview/server/service";
import { turnRequestSchema } from "@/features/interview/schemas";

import { visitorId } from "@/server/http/visitor";

export function POST(request: Request) {
  return respond(async () => {
    const input = await parseBody(request, turnRequestSchema);
    await enforceRateLimit("turn");
    const visitor = await visitorId();
    const session = await takeTurn(input, visitor);
    after(() => prepareNextQuestion(session.id, visitor));
    return session;
  });
}
