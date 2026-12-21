import { locateQuote } from "@/shared/lib/evidence";
import type { AnswerReview, InterviewLlm } from "@/features/interview/llm/port";
import {
  evaluationSchema,
  MAX_CLARIFICATIONS,
  finalReportSchema,
  questionSchema,
  reportSynthesisSchema,
  rubricSchema,
  topicPlanSchema,
  type Topic,
} from "@/features/interview/schemas";
import { startingDifficulty } from "@/features/interview/domain/depth";
import { introductionFor } from "@/features/interview/domain/introduction";
import { decideNextAction, overallScore, reconcileBand, type Decision } from "@/features/interview/domain/scoring";
import { aggregateSpeech } from "@/features/interview/domain/telemetry";
import { alignTopics, profileFromCatalog, verifyProfile } from "@/features/position/domain/roleProfile";
import { roleProfileSchema } from "@/features/position/schemas";
import type { CandidateAnswer, InterviewStateType, NextQuestion } from "@/features/interview/graph/state";

type Update = Partial<InterviewStateType>;

/** The job being interviewed for, which every node after roleAnalyst relies on. */
function job({ position, profile, practice }: InterviewStateType) {
  if (!profile) throw new Error("Role profile is missing: roleAnalyst has not run");
  return { position, profile, practice };
}

/** A skipped question scores the minimum without spending a model call on it. */
function skippedReview(topic: Topic): AnswerReview {
  return {
    clarification: false,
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

const heard = ({ content, telemetry }: CandidateAnswer): Pick<Update, "transcript" | "telemetry"> => ({
  transcript: [{ role: "CANDIDATE", content }],
  telemetry: [telemetry],
});

function nextQuestion(decision: Decision, { position, topicIndex }: InterviewStateType): NextQuestion | null {
  if ("difficulty" in decision) return { mode: decision.action, difficulty: decision.difficulty };
  if (decision.action === "finish") return null;
  return { mode: "next_topic", difficulty: startingDifficulty(position.level, topicIndex + 1) };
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

    /** Hears the candidate introduce themselves. Nothing is scored: it only helps choose what to ask. */
    async introductionListener({ pendingAnswers: [answer, ...rest] }: InterviewStateType): Promise<Update> {
      return { pendingAnswers: rest, introduced: true, ...heard(answer) };
    },

    async rubricEvaluator(state: InterviewStateType): Promise<Update> {
      const [answer, ...rest] = state.pendingAnswers;
      const { topicIndex, difficulty, followUpCount, clarifications } = state;
      const topic = state.topics[topicIndex];
      const asked = state.transcript.findLastIndex((line) => line.role === "AI");

      const review = answer.skipped
        ? skippedReview(topic)
        : await llm.evaluate({
            ...job(state),
            topic,
            difficulty,
            question: state.transcript[asked]?.content ?? "",
            answer: answer.content,
            transcript: state.transcript.slice(0, Math.max(0, asked)),
          });

      if (review.clarification && clarifications < MAX_CLARIFICATIONS) {
        return {
          pendingAnswers: rest,
          clarifications: clarifications + 1,
          next: { mode: "clarify", difficulty },
          ...heard(answer),
        };
      }

      const rubric = rubricSchema.parse(review.rubric);
      const earlier = followUpCount ? state.evaluations.slice(-followUpCount) : [];
      const decision = decideNextAction({
        asked: [...earlier, { difficulty, depthScore: rubric.depthScore }],
        topicIndex,
        topicCount: state.topics.length,
        skipped: answer.skipped,
      });
      const evaluation = evaluationSchema.parse({
        ...rubric,
        // A quote the candidate never said is dropped, not shown.
        evidenceQuote: locateQuote(answer.content, rubric.evidenceQuote)?.text ?? "",
        topic: topic.title,
        skill: topic.skill,
        evaluatedBy: review.model,
        difficulty,
        nextAction: decision.action,
      });
      return {
        pendingAnswers: rest,
        clarifications: 0,
        next: nextQuestion(decision, state),
        evaluations: [evaluation],
        ...heard(answer),
      };
    },

    async interviewerNode(state: InterviewStateType): Promise<Update> {
      if (!state.introduced) {
        return { transcript: [{ role: "AI", content: introductionFor(state.position) }] };
      }
      const { mode, difficulty } = state.next ?? {
        mode: "opening",
        difficulty: startingDifficulty(state.position.level, state.topicIndex),
      };
      const moved = {
        opening: {},
        clarify: {},
        follow_up: { followUpCount: state.followUpCount + 1 },
        go_deeper: { followUpCount: state.followUpCount + 1 },
        next_topic: { followUpCount: 0, topicIndex: state.topicIndex + 1 },
      }[mode];
      const { topicIndex } = { ...state, ...moved };
      const { question } = questionSchema.parse({
        question: await llm.askQuestion({
          ...job(state),
          mode,
          difficulty,
          topic: state.topics[topicIndex],
          lastEvaluation: state.evaluations.at(-1) ?? null,
          transcript: state.transcript,
        }),
      });
      return { ...moved, difficulty, next: null, transcript: [{ role: "AI", content: question }] };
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
