import { visitorId } from "@/server/http/visitor";
import { getSession } from "@/features/interview/server/service";
import { reportToMarkdown } from "@/features/report/domain/markdown";
import { ApiError } from "@/server/http/apiError";
import { respond } from "@/server/http/respond";

export function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  return respond(async () => {
    const session = await getSession((await params).id, await visitorId());
    const markdown = session && reportToMarkdown(session);
    if (!markdown) throw new ApiError(404, "There is no finished report with that id");
    return new Response(markdown, {
      headers: {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Disposition": `attachment; filename="verdict-${session.createdAt.slice(0, 10)}.md"`,
      },
    });
  });
}
