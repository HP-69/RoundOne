import { visitorId } from "@/server/http/visitor";
import { ApiError } from "@/server/http/apiError";
import { respond } from "@/server/http/respond";
import { deleteSession, getSession } from "@/features/interview/server/service";

export function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const session = await getSession((await params).id, await visitorId());
    if (!session) throw new ApiError(404, "Interview not found");
    return session;
  });
}

export function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    await deleteSession((await params).id, await visitorId());
    return { deleted: true };
  });
}
