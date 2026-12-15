import { z } from "zod";

export const DOMAINS = {
  backend: { label: "Backend Systems", blurb: "APIs, databases, queues, failure modes" },
  dsa: { label: "Data Structures & Algorithms", blurb: "Problem solving and complexity, out loud" },
  frontend: { label: "Frontend", blurb: "Rendering, state, performance, accessibility" },
  system_design: { label: "System Design", blurb: "Scaling, partitioning, consistency" },
  devops: { label: "DevOps & Cloud", blurb: "Delivery, observability, incidents" },
} as const;

export const LEVELS = {
  junior: { label: "Junior", blurb: "0–2 years" },
  mid: { label: "Mid-level", blurb: "2–5 years" },
  senior: { label: "Senior", blurb: "5–8 years" },
  staff: { label: "Staff", blurb: "8+ years" },
} as const;

export type Domain = keyof typeof DOMAINS;
export type Level = keyof typeof LEVELS;

export const domainSchema = z.enum(Object.keys(DOMAINS) as [Domain, ...Domain[]]);
export const levelSchema = z.enum(Object.keys(LEVELS) as [Level, ...Level[]]);

export const SCRIPTED_EVALUATOR = "scripted";

export const MAX_TOPICS = 5;
export const MAX_FOLLOW_UPS = 2;

/* ---------- Graph and LLM outputs ---------- */

export const topicSchema = z.object({
  title: z.string().trim().min(1).max(120).describe("Short topic name, 2 to 6 words"),
  focus: z.string().trim().min(1).max(400).describe("What a strong answer at this level should cover"),
});
export type Topic = z.infer<typeof topicSchema>;

export const topicPlanSchema = z.object({ topics: z.array(topicSchema).length(MAX_TOPICS) });

const score = z.number().int().min(1).max(5);
export const rubricSchema = z.object({
  depthScore: score.describe("Technical depth: mechanisms and specifics, not just names"),
  accuracyScore: score.describe("Technical correctness of the claims made"),
  clarityScore: score.describe("Structure and ease of following the spoken answer"),
  tradeoffsScore: score.describe("Alternatives, costs and limits considered"),
  evidenceQuote: z
    .string()
    .max(600)
    .describe("Exact contiguous span copied verbatim from the answer, or an empty string if nothing is worth citing"),
  feedback: z.string().trim().min(1).max(900).describe("Two or three sentences of coaching addressed to the candidate as 'you'"),
});
export type Rubric = z.infer<typeof rubricSchema>;

export const nextActionSchema = z.enum(["follow_up", "next_topic", "finish"]);
export type NextAction = z.infer<typeof nextActionSchema>;

export const evaluationSchema = rubricSchema.extend({
  topic: z.string(),
  nextAction: nextActionSchema,
});
export type Evaluation = z.infer<typeof evaluationSchema>;

export const questionSchema = z.object({
  question: z.string().trim().min(1).max(700).describe("One to three natural spoken sentences, no markdown"),
});

export const VERDICT_BANDS = ["Strong Hire", "Hire", "Lean No Hire", "No Hire"] as const;
export const verdictBandSchema = z.enum(VERDICT_BANDS);
export type VerdictBand = z.infer<typeof verdictBandSchema>;

const bullets = z.array(z.string().trim().min(1).max(500)).min(1).max(5);
export const reportSynthesisSchema = z.object({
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
export const MAX_CONTEXT_CHARS = 15_000;

export const startRequestSchema = z.object({
  domain: domainSchema,
  level: levelSchema,
  resumeContext: z.string().trim().max(MAX_CONTEXT_CHARS).optional(),
});
export type StartRequest = z.infer<typeof startRequestSchema>;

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
  z.object({ action: z.literal("end"), sessionId: z.string().min(1) }),
]);
export type TurnRequest = z.infer<typeof turnRequestSchema>;

/* ---------- API output ---------- */

export type MessageView = {
  id: string;
  role: "AI" | "CANDIDATE";
  content: string;
  durationMs: number | null;
  wordCount: number;
  fillerWordCount: number;
  responseLatencyMs: number | null;
};

export type EvaluationView = Evaluation & { id: string; messageId: string };

export type SessionView = {
  id: string;
  domain: Domain;
  level: Level;
  evaluator: string;
  status: "IN_PROGRESS" | "COMPLETED";
  topics: Topic[];
  topicIndex: number;
  followUpCount: number;
  createdAt: string;
  completedAt: string | null;
  messages: MessageView[];
  evaluations: EvaluationView[];
  report: FinalReportData | null;
};
