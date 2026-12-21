import "dotenv/config";
import { SAMPLES } from "@/evals/samples";
import { db } from "@/server/db/client";
import { startInterview, takeTurn } from "@/features/interview/server/service";
import { createScriptedLlm } from "@/features/interview/llm/scripted";
import { startRequestSchema } from "@/features/interview/schemas";
import { countWords } from "@/features/interview/domain/telemetry";

/** Owns the interview while it is played; released at the end so that everyone can read it. */
const SEEDER = "seed";

/** Replaces the public sample with one finished sample interview, played through the real service with the scripted evaluator. */
async function main() {
  const sample = SAMPLES.find((s) => s.name === "Fades after three topics")!;
  const llm = createScriptedLlm();
  let session = await startInterview(startRequestSchema.parse(sample), SEEDER, llm);

  for (let turn = 0; session.status === "IN_PROGRESS"; turn++) {
    const attempts = sample.answers[session.topicIndex];
    const answer = attempts[Math.min(session.followUpCount, attempts.length - 1)];
    session = await takeTurn(
      {
        action: "answer",
        sessionId: session.id,
        questionId: session.messages.at(-1)!.id,
        answer,
        speech: {
          durationMs: countWords(answer) * (400 + (turn % 3) * 40),
          responseLatencyMs: 1100 + (turn % 4) * 450,
        },
      },
      SEEDER,
      llm,
    );
  }
  await db().interviewSession.deleteMany({ where: { visitorId: null, evaluator: llm.name } });
  await db().interviewSession.update({ where: { id: session.id }, data: { visitorId: null } });
  console.log(`Seeded a sample report: /report/${session.id}`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => db().$disconnect());
