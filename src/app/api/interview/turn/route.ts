import { parseBody, respond } from "@/server/http/respond";
import { takeTurn } from "@/features/interview/server/service";
import { turnRequestSchema } from "@/features/interview/schemas";

import { visitorId } from "@/server/http/visitor";

export function POST(request: Request) {
  return respond(async () => takeTurn(await parseBody(request, turnRequestSchema), await visitorId()));
}
