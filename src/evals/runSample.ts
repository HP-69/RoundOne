import { runInterviewGraph } from "@/features/interview/graph/interviewGraph";
import type { InterviewStateType } from "@/features/interview/graph/state";
import type { InterviewLlm } from "@/features/interview/llm/port";
import { startingDifficulty } from "@/features/interview/domain/depth";
import { evaluationSchema, finalReportSchema, MAX_FOLLOW_UPS, type Evaluation } from "@/features/interview/schemas";
import { createScriptedLlm } from "@/features/interview/llm/scripted";
import { profileFromCatalog } from "@/features/position/domain/roleProfile";
import { positionInputSchema } from "@/features/position/schemas";
import { countFillerWords, countWords } from "@/features/interview/domain/telemetry";
import type { Sample } from "@/evals/samples";

export type SampleResult = { sample: Sample; state: InterviewStateType; path: string; problems: string[] };

const CODE = { follow_up: "U", go_deeper: "D", next_topic: "N", finish: "F" } as const;
const SPEAKING_WPM = 140;

/** Plays one sample the way the app does: one graph run per answer, state carried between runs. */
export async function runSample(sample: Sample, llm: InterviewLlm): Promise<SampleResult> {
  const position = positionInputSchema.parse(sample);
  const profile = profileFromCatalog(position);
  if (!profile) throw new Error(`${sample.title} is not in the catalog`);
  // Topics are pinned so that the written answers match the questions in live runs too.
  const topics = await createScriptedLlm().planTopics({
    position,
    profile,
    practice: null,
    topicCount: sample.answers.length,
  });
  const opening = await llm.askQuestion({
    position,
    profile,
    practice: null,
    mode: "opening",
    topic: topics[0],
    difficulty: startingDifficulty(position.level, 0),
    lastEvaluation: null,
    transcript: [],
  });

  let state: Partial<InterviewStateType> = {
    profile,
    topics,
    topicCount: topics.length,
    topicIndex: 0,
    followUpCount: 0,
    difficulty: startingDifficulty(position.level, 0),
    introduced: true,
    transcript: [{ role: "AI", content: opening }],
  };
  const problems: string[] = [];
  const maxTurns = topics.length * (MAX_FOLLOW_UPS + 1);

  for (let turn = 0; turn < maxTurns && !state.report; turn++) {
    const { topicIndex = 0, followUpCount = 0, difficulty = 1, evaluations = [] } = state;
    const attempts = sample.answers[topicIndex];
    const content = attempts[Math.min(followUpCount, attempts.length - 1)];
    const wordCount = countWords(content);
    const next = await runInterviewGraph(llm, {
      ...state,
      position,
      pendingAnswers: [
        {
          content,
          telemetry: {
            wordCount,
            fillerWordCount: countFillerWords(content),
            durationMs: Math.round((wordCount / SPEAKING_WPM) * 60_000),
            responseLatencyMs: 1200,
          },
        },
      ],
    });
    problems.push(
      ...checkTurn(
        turn,
        content,
        { topicIndex, followUpCount, difficulty, topicCount: topics.length, scored: evaluations },
        next,
      ),
    );
    state = next;
  }

  const finished = state as InterviewStateType;
  if (!finalReportSchema.safeParse(finished.report).success) problems.push("no valid final report");
  return { sample, state: finished, path: finished.evaluations.map((e) => CODE[e.nextAction]).join(""), problems };
}

/** The routing rules, restated independently of `decideNextAction` so a bug there is caught here. */
function checkTurn(
  turn: number,
  answer: string,
  before: {
    topicIndex: number;
    followUpCount: number;
    difficulty: number;
    topicCount: number;
    scored: Evaluation[];
  },
  after: InterviewStateType,
): string[] {
  const problems: string[] = [];
  const say = (message: string) => problems.push(`turn ${turn + 1}: ${message}`);

  const parsed = evaluationSchema.safeParse(after.evaluations.at(-1));
  if (!parsed.success) return [`turn ${turn + 1}: evaluation does not match the schema`];
  const { depthScore, accuracyScore, evidenceQuote, nextAction } = parsed.data;
  const passed = depthScore >= 3 && accuracyScore >= 3;

  const isLast = before.topicIndex === before.topicCount - 1;
  const onTopic = before.scored.filter((e) => e.topic === parsed.data.topic).map((e) => e.difficulty as number);
  const room = before.followUpCount < 2;
  const unasked = (difficulty: number) => difficulty >= 1 && difficulty <= 3 && !onTopic.includes(difficulty);
  const harder = room && passed && unasked(before.difficulty + 1);
  const easier = room && !passed && (!onTopic.includes(before.difficulty) || unasked(before.difficulty - 1));
  const expected = harder ? "go_deeper" : easier ? "follow_up" : isLast ? "finish" : "next_topic";
  if (nextAction !== expected) say(`routed to ${nextAction}, expected ${expected}`);

  const position = { follow_up: [0, 1], go_deeper: [0, 1], next_topic: [1, -before.followUpCount], finish: [0, 0] }[
    nextAction
  ];
  if (
    after.topicIndex !== before.topicIndex + position[0] ||
    after.followUpCount !== before.followUpCount + position[1]
  ) {
    say(`moved to topic ${after.topicIndex}, follow-up ${after.followUpCount}`);
  }
  const change = after.difficulty - before.difficulty;
  if (nextAction === "go_deeper" && change !== 1) say(`difficulty changed by ${change}, expected 1`);
  if (nextAction === "follow_up" && change > 0) say("a weak answer led to a harder question");
  if (Boolean(after.report) !== (nextAction === "finish")) say("report generated at the wrong time");
  if (!answer.includes(evidenceQuote)) say("evidence quote is not verbatim");
  return problems;
}
