import type { EvaluationView, MessageView, SessionView } from "@/features/interview/schemas";

export type Turn = { question: string; answer: MessageView; evaluation: EvaluationView };

/** Matches each evaluated answer with the question before it. */
export function pairTurns(session: SessionView): Turn[] {
  const evaluations = new Map(session.evaluations.map((e) => [e.messageId, e]));
  return session.messages.flatMap((message, i) => {
    const evaluation = evaluations.get(message.id);
    return evaluation ? [{ question: session.messages[i - 1].content, answer: message, evaluation }] : [];
  });
}
