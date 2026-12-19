import { db } from "@/server/db/client";
import { log } from "@/server/observability/logger";

export const dynamic = "force-dynamic";

/** For load balancers: 200 only when this instance can reach the database. */
export async function GET() {
  try {
    await db().$queryRaw`SELECT 1`;
    return Response.json({ status: "ok" });
  } catch (error) {
    log.error("health.database_unreachable", { error });
    return Response.json({ status: "unavailable" }, { status: 503 });
  }
}
