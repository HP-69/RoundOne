import { startingDifficulty } from "@/features/interview/domain/depth";
import type { InterviewLlm, QuestionInput } from "@/features/interview/llm/port";
import { preparedQuestionSchema, type PreparedQuestion, type Topic } from "@/features/interview/schemas";

type Input = Omit<QuestionInput, "mode" | "difficulty" | "topic"> & { topics: Topic[]; topicIndex: number };

/** Writes the next topic's question while the candidate is still busy with this one. Null after the last topic. */
export async function prepareQuestion(
  llm: InterviewLlm,
  { topics, topicIndex, ...input }: Input,
): Promise<PreparedQuestion | null> {
  const next = topicIndex + 1;
  if (next >= topics.length) return null;
  const difficulty = startingDifficulty(input.position.level, next);
  const question = await llm.askQuestion({ ...input, mode: "prepare_topic", difficulty, topic: topics[next] });
  return preparedQuestionSchema.parse({ topicIndex: next, difficulty, question });
}
