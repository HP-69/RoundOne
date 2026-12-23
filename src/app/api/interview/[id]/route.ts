import { ApiError } from "@/server/http/apiError";
import { respond } from "@/server/http/respond";
import { getSession } from "@/features/interview/server/service";

export function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const session = await getSession((await params).id);
    if (!session) throw new ApiError(404, "Interview not found");
    return session;
  });
}
