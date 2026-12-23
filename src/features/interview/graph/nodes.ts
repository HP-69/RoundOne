import { locateQuote } from "@/features/interview/domain/evidence";
import type { InterviewLlm } from "@/features/interview/llm/port";
import {
  evaluationSchema,
  finalReportSchema,
  MAX_TOPICS,
  questionSchema,
  reportSynthesisSchema,
  rubricSchema,
  topicPlanSchema,
} from "@/features/interview/schemas";
import { decideNextAction, overallScore, reconcileBand } from "@/features/interview/domain/scoring";
import { aggregateSpeech } from "@/features/interview/domain/telemetry";
import type { InterviewStateType } from "@/features/interview/graph/state";

type Update = Partial<InterviewStateType>;

export function createNodes(llm: InterviewLlm) {
  return {
    async contextLoader(state: InterviewStateType): Promise<Update> {
      const { topics } = topicPlanSchema.parse({ topics: (await llm.planTopics(state)).slice(0, MAX_TOPICS) });
      return { topics, topicIndex: 0, followUpCount: 0 };
    },

    async rubricEvaluator(state: InterviewStateType): Promise<Update> {
      const [answer, ...rest] = state.pendingAnswers;
      const topic = state.topics[state.topicIndex];
      const question = state.transcript.findLast((line) => line.role === "AI")?.content ?? "";

      const rubric = rubricSchema.parse(await llm.evaluate({ ...state, topic, question, answer: answer.content }));
      const evaluation = evaluationSchema.parse({
        ...rubric,
        // A quote the candidate never said is dropped, not shown.
        evidenceQuote: locateQuote(answer.content, rubric.evidenceQuote)?.text ?? "",
        topic: topic.title,
        nextAction: decideNextAction({
          depthScore: rubric.depthScore,
          followUpCount: state.followUpCount,
          topicIndex: state.topicIndex,
          topicCount: state.topics.length,
        }),
      });
      return {
        pendingAnswers: rest,
        transcript: [{ role: "CANDIDATE", content: answer.content }],
        telemetry: [answer.telemetry],
        evaluations: [evaluation],
      };
    },

    async interviewerNode(state: InterviewStateType): Promise<Update> {
      const lastEvaluation = state.evaluations.at(-1) ?? null;
      const mode = lastEvaluation ? (lastEvaluation.nextAction === "follow_up" ? "follow_up" : "next_topic") : "opening";
      const position = {
        topicIndex: mode === "next_topic" ? state.topicIndex + 1 : state.topicIndex,
        followUpCount: mode === "follow_up" ? state.followUpCount + 1 : 0,
      };
      const { question } = questionSchema.parse({
        question: await llm.askQuestion({ ...state, mode, lastEvaluation, topic: state.topics[position.topicIndex] }),
      });
      return { ...position, transcript: [{ role: "AI", content: question }] };
    },

    async reportGenerator(state: InterviewStateType): Promise<Update> {
      const score = overallScore(state.evaluations);
      const synthesis = reportSynthesisSchema.parse(await llm.synthesizeReport({ ...state, overallScore: score }));
      return {
        report: finalReportSchema.parse({
          ...synthesis,
          verdictBand: reconcileBand(score, synthesis.verdictBand),
          overallScore: score,
          ...aggregateSpeech(state.telemetry),
        }),
      };
    },
  };
}
