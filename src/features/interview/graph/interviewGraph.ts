import { END, START, StateGraph } from "@langchain/langgraph";
import type { InterviewLlm } from "@/features/interview/llm/port";
import { MAX_FOLLOW_UPS, MAX_TOPICS } from "@/features/interview/schemas";
import { createNodes } from "@/features/interview/graph/nodes";
import { InterviewState, type InterviewStateType } from "@/features/interview/graph/state";

/** Longest possible run: every topic uses all its follow-ups, two nodes per answer, plus setup and report. */
export const RECURSION_LIMIT = MAX_TOPICS * (MAX_FOLLOW_UPS + 1) * 2 + 5;

export function routeEntry(state: InterviewStateType) {
  if (state.topics.length === 0) return "contextLoader";
  if (state.endRequested) return "reportGenerator";
  return "rubricEvaluator";
}

export function routeAfterEvaluation(state: InterviewStateType) {
  return state.evaluations.at(-1)?.nextAction === "finish" ? "reportGenerator" : "interviewerNode";
}

/** Loops while answers are queued; otherwise hands control back to the candidate. */
export function routeAfterQuestion(state: InterviewStateType) {
  return state.pendingAnswers.length > 0 ? "rubricEvaluator" : END;
}

export function buildInterviewGraph(llm: InterviewLlm) {
  const nodes = createNodes(llm);
  return new StateGraph(InterviewState)
    .addNode("contextLoader", nodes.contextLoader)
    .addNode("rubricEvaluator", nodes.rubricEvaluator)
    .addNode("interviewerNode", nodes.interviewerNode)
    .addNode("reportGenerator", nodes.reportGenerator)
    .addConditionalEdges(START, routeEntry, ["contextLoader", "rubricEvaluator", "reportGenerator"])
    .addEdge("contextLoader", "interviewerNode")
    .addConditionalEdges("rubricEvaluator", routeAfterEvaluation, ["interviewerNode", "reportGenerator"])
    .addConditionalEdges("interviewerNode", routeAfterQuestion, ["rubricEvaluator", END])
    .addEdge("reportGenerator", END)
    .compile();
}

export async function runInterviewGraph(llm: InterviewLlm, input: Partial<InterviewStateType>): Promise<InterviewStateType> {
  return buildInterviewGraph(llm).invoke(
    { topics: [], topicIndex: 0, followUpCount: 0, pendingAnswers: [], endRequested: false, resumeContext: null, report: null, ...input },
    { recursionLimit: RECURSION_LIMIT },
  );
}
