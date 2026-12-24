import { END, START, StateGraph } from "@langchain/langgraph";
import type { InterviewLlm } from "@/features/interview/llm/port";
import { DEFAULT_TOPICS, MAX_CLARIFICATIONS, MAX_FOLLOW_UPS, MAX_TOPICS } from "@/features/interview/schemas";
import { createNodes } from "@/features/interview/graph/nodes";
import { InterviewState, type InterviewStateType } from "@/features/interview/graph/state";

/** Longest possible run: every follow-up used and every question reworded, two nodes per reply, plus setup, introduction and report. */
export const RECURSION_LIMIT = MAX_TOPICS * (MAX_FOLLOW_UPS + 1) * (MAX_CLARIFICATIONS + 1) * 2 + 7;

const listener = (state: InterviewStateType) => (state.introduced ? "rubricEvaluator" : "introductionListener");

export function routeEntry(state: InterviewStateType) {
  if (state.topics.length === 0) return "roleAnalyst";
  if (state.endRequested) return "reportGenerator";
  return listener(state);
}

export function routeAfterEvaluation(state: InterviewStateType) {
  return state.next ? "interviewerNode" : "reportGenerator";
}

/** Loops while answers are queued; otherwise hands control back to the candidate. */
export function routeAfterQuestion(state: InterviewStateType) {
  return state.pendingAnswers.length > 0 ? listener(state) : END;
}

export function buildInterviewGraph(llm: InterviewLlm) {
  const nodes = createNodes(llm);
  return new StateGraph(InterviewState)
    .addNode("roleAnalyst", nodes.roleAnalyst)
    .addNode("contextLoader", nodes.contextLoader)
    .addNode("introductionListener", nodes.introductionListener)
    .addNode("rubricEvaluator", nodes.rubricEvaluator)
    .addNode("interviewerNode", nodes.interviewerNode)
    .addNode("reportGenerator", nodes.reportGenerator)
    .addConditionalEdges(START, routeEntry, [
      "roleAnalyst",
      "introductionListener",
      "rubricEvaluator",
      "reportGenerator",
    ])
    .addEdge("roleAnalyst", "contextLoader")
    .addEdge("contextLoader", "interviewerNode")
    .addEdge("introductionListener", "interviewerNode")
    .addConditionalEdges("rubricEvaluator", routeAfterEvaluation, ["interviewerNode", "reportGenerator"])
    .addConditionalEdges("interviewerNode", routeAfterQuestion, ["introductionListener", "rubricEvaluator", END])
    .addEdge("reportGenerator", END)
    .compile();
}

type GraphInput = Partial<InterviewStateType> & Pick<InterviewStateType, "position">;

export async function runInterviewGraph(llm: InterviewLlm, input: GraphInput): Promise<InterviewStateType> {
  return buildInterviewGraph(llm).invoke(
    {
      profile: null,
      practice: null,
      github: null,
      topicCount: DEFAULT_TOPICS,
      topics: [],
      topicIndex: 0,
      followUpCount: 0,
      difficulty: 1,
      clarifications: 0,
      introduced: false,
      prepared: null,
      pendingAnswers: [],
      endRequested: false,
      report: null,
      ...input,
      next: null,
    },
    { recursionLimit: RECURSION_LIMIT },
  );
}
