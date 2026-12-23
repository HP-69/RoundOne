import { saveLiveTurn } from "@/features/interview/server/liveCalls";
import { db } from "@/server/db/client";

/** Run with tsx, because Playwright cannot load the Prisma client itself. Takes the interview id and a LiveTurn. */
const [id, turn] = process.argv.slice(2);

async function main() {
  await db().interviewSession.update({ where: { id }, data: { realtimeCallId: "rtc_e2e" } });
  await saveLiveTurn(id, "rtc_e2e", JSON.parse(turn));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db().$disconnect());
