import { parseBody, respond } from "@/server/http/respond";
import { takeTurn } from "@/lib/interviewService";
import { turnRequestSchema } from "@/features/interview/schemas";

export function POST(request: Request) {
  return respond(async () => takeTurn(await parseBody(request, turnRequestSchema)));
}
