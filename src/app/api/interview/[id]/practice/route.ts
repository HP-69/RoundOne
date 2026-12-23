import { practiseAgain } from "@/features/interview/server/service";
import { respond } from "@/server/http/respond";
import { visitorId } from "@/server/http/visitor";

export function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => practiseAgain((await params).id, await visitorId()));
}
