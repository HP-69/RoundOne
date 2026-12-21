import { locateQuote } from "@/shared/lib/evidence";
import type { InterviewLlm } from "@/features/interview/llm/port";
import {
  evaluationSchema,
  finalReportSchema,
  questionSchema,
  reportSynthesisSchema,
  rubricSchema,
  topicPlanSchema,
  type Rubric,
  type Topic,
} from "@/features/interview/schemas";
import { decideNextAction, overallScore, reconcileBand } from "@/features/interview/domain/scoring";
import { aggregateSpeech } from "@/features/interview/domain/telemetry";
import { alignTopics, profileFromCatalog, verifyProfile } from "@/features/position/domain/roleProfile";
import { roleProfileSchema } from "@/features/position/schemas";
import type { InterviewStateType } from "@/features/interview/graph/state";

type Update = Partial<InterviewStateType>;

/** The job being interviewed for, which every node after roleAnalyst relies on. */
function job({ position, profile, practice }: InterviewStateType) {
  if (!profile) throw new Error("Role profile is missing: roleAnalyst has not run");
  return { position, profile, practice };
}

/** A skipped question scores the minimum without spending a model call on it. */
function skippedEvaluation(topic: Topic): { rubric: Rubric; model: string } {
  return {
    model: "rule: skipped",
    rubric: {
      depthScore: 1,
      accuracyScore: 1,
      clarityScore: 1,
      tradeoffsScore: 1,
      evidenceQuote: "",
      feedback: "You skipped this question. In a real interview, say what you do know and reason from there.",
      strongerAnswer: topic.focus,
    },
  };
}

export function createNodes(llm: InterviewLlm) {
  return {
    async roleAnalyst({ position, profile: existing }: InterviewStateType): Promise<Update> {
      if (existing) return {};
      const known = profileFromCatalog(position);
      if (known) return { profile: known };
      const profile = roleProfileSchema.parse(await llm.analyseRole(position));
      return { profile: verifyProfile(profile, position) };
    },

    async contextLoader(state: InterviewStateType): Promise<Update> {
      const { topicCount } = state;
      const planned = await llm.planTopics({ ...job(state), topicCount });
      const { topics } = topicPlanSchema(topicCount).parse({ topics: planned });
      return { topics: alignTopics(job(state).profile, topics), topicIndex: 0, followUpCount: 0 };
    },

    async rubricEvaluator(state: InterviewStateType): Promise<Update> {
      const [answer, ...rest] = state.pendingAnswers;
      const topic = state.topics[state.topicIndex];
      const question = state.transcript.findLast((line) => line.role === "AI")?.content ?? "";

      const scored = answer.skipped
        ? skippedEvaluation(topic)
        : await llm.evaluate({ ...job(state), topic, question, answer: answer.content });
      const rubric = rubricSchema.parse(scored.rubric);
      const evaluation = evaluationSchema.parse({
        ...rubric,
        // A quote the candidate never said is dropped, not shown.
        evidenceQuote: locateQuote(answer.content, rubric.evidenceQuote)?.text ?? "",
        topic: topic.title,
        skill: topic.skill,
        evaluatedBy: scored.model,
        nextAction: decideNextAction({
          depthScore: rubric.depthScore,
          followUpCount: state.followUpCount,
          topicIndex: state.topicIndex,
          topicCount: state.topics.length,
          skipped: answer.skipped,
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
      const mode = lastEvaluation
        ? lastEvaluation.nextAction === "follow_up"
          ? "follow_up"
          : "next_topic"
        : "opening";
      const next = {
        topicIndex: mode === "next_topic" ? state.topicIndex + 1 : state.topicIndex,
        followUpCount: mode === "follow_up" ? state.followUpCount + 1 : 0,
      };
      const { question } = questionSchema.parse({
        question: await llm.askQuestion({
          ...job(state),
          mode,
          lastEvaluation,
          topic: state.topics[next.topicIndex],
          transcript: state.transcript,
        }),
      });
      return { ...next, transcript: [{ role: "AI", content: question }] };
    },

    async reportGenerator(state: InterviewStateType): Promise<Update> {
      const score = overallScore(state.evaluations);
      const synthesis = reportSynthesisSchema.parse(
        await llm.synthesizeReport({ ...state, ...job(state), overallScore: score }),
      );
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
