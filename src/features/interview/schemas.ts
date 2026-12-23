import { z } from "zod";
import { githubBriefSchema } from "@/lib/githubBrief";
import { positionInputSchema, type Position, type RoleProfile } from "@/features/position/schemas";

export const SCRIPTED_EVALUATOR = "scripted";

export const TOPIC_COUNTS = [3, 5, 7] as const;
export const DEFAULT_TOPICS = 5;
export const MAX_TOPICS = 7;
export const MAX_FOLLOW_UPS = 2;
/** How often one question may be reworded before the reply is scored as an answer. */
export const MAX_CLARIFICATIONS = 2;

/** 1 = foundations, 2 = applied, 3 = advanced. See domain/depth.ts. */
export const difficultySchema = z.union([z.literal(1), z.literal(2), z.literal(3)]);
export type Difficulty = z.infer<typeof difficultySchema>;

/** How the candidate and the interviewer talk to each other. */
export const TRANSPORT_MODES = ["realtime", "deepgram_stt", "text_demo"] as const;
export const transportModeSchema = z.enum(TRANSPORT_MODES);
export type TransportMode = z.infer<typeof transportModeSchema>;

/** What turned the candidate's words into text. */
export type TranscriptSource = "openai_realtime" | "deepgram" | "manual";

/** Kept on the session, so every later prompt sees the same facts about the candidate. */
export const candidateContextSchema = z.object({
  github: githubBriefSchema.nullable(),
  /** What the job is, in a sentence or two. */
  job: z.string(),
  /** Resume lines that support a requirement, word for word. */
  resume: z.array(z.string()),
});
export type CandidateContext = z.infer<typeof candidateContextSchema>;

/* ---------- Graph and LLM outputs ---------- */

export const QUESTION_KINDS = {
  concept: "Explain how something works and why",
  scenario: "Decide what to do in a realistic situation from this job",
  debugging: "Work out why something is failing",
  design: "Design a component or system and defend the choices",
  experience: "Describe something they really did, and what came of it",
} as const;
export type QuestionKind = keyof typeof QUESTION_KINDS;

export const topicSchema = z.object({
  title: z.string().trim().min(1).max(120).describe("Short topic name, 2 to 6 words"),
  skill: z
    .string()
    .trim()
    .min(1)
    .max(60)
    .describe("The requirement this tests, copied exactly from the requirements list"),
  kind: z.enum(Object.keys(QUESTION_KINDS) as [QuestionKind, ...QuestionKind[]]),
  focus: z
    .string()
    .trim()
    .min(1)
    .max(400)
    .describe("What someone strong would cover, from the basics to the advanced points"),
  reason: z.string().trim().min(1).max(240).describe("One sentence on why someone hiring for this job would ask it"),
});
export type Topic = z.infer<typeof topicSchema>;

export const topicPlanSchema = (count: number) => z.object({ topics: z.array(topicSchema).length(count) });

const score = z.number().int().min(1).max(5);
export const rubricSchema = z.object({
  // Evidence comes first so that the scores rest on it.
  evidenceQuote: z
    .string()
    .max(600)
    .describe("Exact contiguous span copied verbatim from the answer, or an empty string if nothing is worth citing"),
  depthScore: score.describe("Technical depth: mechanisms and specifics, not just names"),
  accuracyScore: score.describe("Technical correctness of the claims made"),
  clarityScore: score.describe("Structure and ease of following the spoken answer"),
  tradeoffsScore: score.describe("Alternatives, costs and limits considered"),
  feedback: z
    .string()
    .trim()
    .min(1)
    .max(900)
    .describe("Two or three sentences of coaching addressed to the candidate as 'you'"),
  strongerAnswer: z
    .string()
    .trim()
    .min(1)
    .max(900)
    .describe("Two or three sentences on what a strong answer for this job would have covered"),
});
export type Rubric = z.infer<typeof rubricSchema>;

/** What a model returns for one reply. The kind comes first, so it is decided before any score. */
export const answerReviewSchema = z.object({
  kind: z
    .enum(["answer", "clarification"])
    .describe(
      "clarification only if they ask the interviewer to repeat, reword or explain the question and attempt no answer. Not knowing is an answer",
    ),
  ...rubricSchema.shape,
  acknowledgement: z
    .string()
    .trim()
    .max(200)
    .describe("One short spoken sentence thanking them and naming something they actually said. No judgement"),
  followUp: z.string().trim().max(500).describe("What to say next, following the instructions. May be an empty string"),
});

/** One grade per answer of a finished call. */
export const gradesSchema = (count: number) =>
  z.object({
    grades: z
      .array(
        z.object({
          number: z.number().int().describe("The number of the answer being graded"),
          kind: answerReviewSchema.shape.kind,
          ...rubricSchema.shape,
        }),
      )
      .length(count),
  });

/** follow_up stays at the same depth or eases off; go_deeper asks something harder on the same topic. */
export const nextActionSchema = z.enum(["follow_up", "go_deeper", "next_topic", "finish"]);
export type NextAction = z.infer<typeof nextActionSchema>;

export const evaluationSchema = rubricSchema.extend({
  topic: z.string(),
  skill: z.string(),
  evaluatedBy: z.string(),
  /** How hard the question was. */
  difficulty: difficultySchema,
  nextAction: nextActionSchema,
});
export type Evaluation = z.infer<typeof evaluationSchema>;

export const MAX_QUESTION_CHARS = 700;
export const questionSchema = z.object({
  question: z
    .string()
    .trim()
    .min(1)
    .max(MAX_QUESTION_CHARS)
    .describe("One to three natural spoken sentences, no markdown"),
});

export const preparedQuestionSchema = questionSchema.extend({
  topicIndex: z.number().int(),
  difficulty: difficultySchema,
});
export type PreparedQuestion = z.infer<typeof preparedQuestionSchema>;

export const VERDICT_BANDS = ["Strong Hire", "Hire", "Lean No Hire", "No Hire"] as const;
export const verdictBandSchema = z.enum(VERDICT_BANDS);
export type VerdictBand = z.infer<typeof verdictBandSchema>;

const bullets = z.array(z.string().trim().min(1).max(500)).min(1).max(5);
export const reportSynthesisSchema = z.object({
  /** Empty on reports written before summaries existed. */
  summary: z.string().trim().max(1500).describe("Three to five sentences on how deep their knowledge goes"),
  verdictBand: verdictBandSchema,
  strengths: bullets,
  weakAreas: bullets,
  nextSteps: bullets,
});
export type ReportSynthesis = z.infer<typeof reportSynthesisSchema>;

export const speechMetricsSchema = z.object({
  avgWpm: z.number().nullable(),
  totalFillerWords: z.number().int(),
  avgResponseLatencyMs: z.number().int().nullable(),
});
export type SpeechMetrics = z.infer<typeof speechMetricsSchema>;

export const finalReportSchema = reportSynthesisSchema
  .extend({ overallScore: z.number().min(1).max(5) })
  .extend(speechMetricsSchema.shape);
export type FinalReportData = z.infer<typeof finalReportSchema>;

/* ---------- API inputs ---------- */

export const MAX_ANSWER_CHARS = 12_000;
export const startRequestSchema = positionInputSchema.extend({
  topicCount: z.union(TOPIC_COUNTS.map((n) => z.literal(n))).default(DEFAULT_TOPICS),
  /** Username or profile link. The server reads the profile itself, so a client cannot make one up. */
  github: z.string().trim().max(200).optional(),
  /** Left out, the server picks the best one it has keys for. */
  transportMode: transportModeSchema.optional(),
});
/** What a client sends; defaults may be left out. */
export type StartRequest = z.input<typeof startRequestSchema>;
export type StartInput = z.output<typeof startRequestSchema>;

/** Timings measured in the browser from Deepgram word timestamps. Absent for typed answers. */
export const speechTimingSchema = z.object({
  durationMs: z.number().int().min(0).max(3_600_000),
  responseLatencyMs: z.number().int().min(0).max(3_600_000).nullable(),
});
export type SpeechTiming = z.infer<typeof speechTimingSchema>;

export const turnRequestSchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("answer"),
    sessionId: z.string().min(1),
    /** The question being answered; rejects stale tabs and double submits. */
    questionId: z.string().min(1),
    answer: z.string().trim().min(1, "Answer is empty").max(MAX_ANSWER_CHARS),
    speech: speechTimingSchema.optional(),
  }),
  z.object({ action: z.literal("skip"), sessionId: z.string().min(1), questionId: z.string().min(1) }),
  z.object({ action: z.literal("end"), sessionId: z.string().min(1) }),
]);
export type TurnRequest = z.infer<typeof turnRequestSchema>;

export const liveCallRequestSchema = z.object({
  sessionId: z.string().min(1),
  sdpOffer: z.string().max(60_000).startsWith("v=0", "That is not a WebRTC offer"),
});

/* ---------- API output ---------- */

/** Where a live call can go when it can't continue. */
export const fallbackRequestSchema = z.object({ transportMode: transportModeSchema.exclude(["realtime"]) });
export type FallbackMode = z.infer<typeof fallbackRequestSchema>["transportMode"];

export type LiveCallAnswer = {
  sdpAnswer: string;
  /** The call ends by itself after this long. */
  minutes: number;
};

export type MessageView = {
  id: string;
  role: "AI" | "CANDIDATE";
  content: string;
  durationMs: number | null;
  wordCount: number;
  fillerWordCount: number;
  responseLatencyMs: number | null;
  skipped: boolean;
};

export type EvaluationView = Evaluation & { id: string; messageId: string };

export type SessionView = {
  id: string;
  position: Omit<Position, "jobDescription" | "resume">;
  roleProfile: RoleProfile;
  evaluator: string;
  /** Samples can be read by anyone but belong to nobody. */
  isSample: boolean;
  status: "IN_PROGRESS" | "COMPLETED";
  topics: Topic[];
  topicIndex: number;
  followUpCount: number;
  difficulty: Difficulty;
  /** False while the candidate is still introducing themselves, which is not scored. */
  introduced: boolean;
  createdAt: string;
  completedAt: string | null;
  transportMode: TransportMode;
  /** The conversation is over, though the report may not be written yet. */
  endedAt: string | null;
  /** How many answers there are to score, whether or not that has happened yet. */
  answered: number;
  /** Public repositories the interviewer knows about. */
  repos: { name: string; url: string }[];
  messages: MessageView[];
  evaluations: EvaluationView[];
  report: FinalReportData | null;
};
