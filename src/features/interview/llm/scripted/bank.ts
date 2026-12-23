import type { QuestionKind } from "@/features/interview/schemas";

export type ScriptedTopic = {
  skill: string;
  kind: QuestionKind;
  focus: string;
  question: string;
  probe: string;
  keywords: string[];
};

const t = (
  skill: string,
  focus: string,
  question: string,
  probe: string,
  keywords: string,
  kind: QuestionKind = "scenario",
): ScriptedTopic => ({
  skill,
  focus,
  question,
  probe,
  kind,
  keywords: keywords.split(" "),
});

/** Hand-written questions for the skills the catalog uses most. */
const BANK: ScriptedTopic[] = [
  t(
    "API design",
    "Resource modelling, idempotency, pagination, versioning",
    "How would you design an API endpoint that creates a payment, so that a client can safely retry it?",
    "What exactly happens on the server when the same request arrives twice?",
    "idempotency key retry unique status transaction duplicate",
  ),
  t(
    "Database indexing",
    "B-trees, selectivity, composite indexes, write cost",
    "A query on a large orders table has become slow. Walk me through how you would find and fix the cause.",
    "How does the database actually use an index to answer that query?",
    "index explain scan selectivity composite b-tree write",
  ),
  t(
    "Caching",
    "Invalidation, TTLs, stampedes, consistency",
    "Where would you add a cache in a read-heavy service, and how would you keep it correct?",
    "What happens at the moment a very popular key expires?",
    "ttl invalidation stale redis stampede eviction consistency",
  ),
  t(
    "Message queues",
    "Delivery guarantees, ordering, dead letters, backpressure",
    "When would you put a queue between two services, and what new problems does that create?",
    "How does your consumer cope with receiving the same message more than once?",
    "at-least-once duplicate idempotent dead-letter ordering backpressure consumer",
  ),
  t(
    "Failure handling",
    "Timeouts, retries, circuit breakers, degradation",
    "One of your downstream dependencies starts responding very slowly. What happens to your service, and what do you do about it?",
    "Which specific mechanism stops that slowness from spreading?",
    "timeout retry backoff circuit jitter degrade pool",
  ),
  t(
    "Hash maps",
    "Hashing, collisions, amortised cost",
    "How does a hash map work, and when would you avoid using one?",
    "What happens to lookups as more keys collide?",
    "hash bucket collision resize load constant order",
  ),
  t(
    "Two pointers and windows",
    "Invariants, when the pattern applies",
    "Describe how you would find the longest substring without repeating characters.",
    "What invariant does your window maintain as it moves?",
    "window pointer set linear left right invariant",
  ),
  t(
    "Trees and traversal",
    "BFS and DFS, recursion, balance",
    "How would you check whether a binary tree is a valid search tree?",
    "Why is comparing each node only with its children not enough?",
    "range min max recursion inorder bound stack",
  ),
  t(
    "Graphs",
    "Representations, shortest path, cycles",
    "How would you find an order in which to run tasks that depend on each other?",
    "How does your approach detect that no valid order exists?",
    "topological cycle indegree queue dfs edges vertices",
  ),
  t(
    "Dynamic programming",
    "Subproblems, recurrence, memory reduction",
    "Explain how you would compute the fewest coins needed to make an amount.",
    "What is the recurrence, in words?",
    "subproblem recurrence memo table base greedy state",
  ),
  t(
    "Rendering",
    "Reconciliation, avoiding wasted work",
    "A page with a long list feels sluggish while typing in a filter box. How do you find out why?",
    "What work is the browser or framework doing on each key press?",
    "profiler render memo virtual debounce layout main",
  ),
  t(
    "State management",
    "Local, shared and server state",
    "How do you decide where a piece of state should live?",
    "What goes wrong when server data is copied into client state?",
    "local lift context server cache derived stale",
  ),
  t(
    "Web performance",
    "Loading metrics, bundles, images",
    "How would you make a slow first page load faster?",
    "Which metric would you move first, and what drives it?",
    "lcp bundle split lazy image cdn preload",
  ),
  t(
    "Accessibility",
    "Semantics, keyboard, focus",
    "How would you build a modal dialog that works for everyone?",
    "What should happen to keyboard focus as it opens and closes?",
    "focus trap keyboard aria escape label dialog",
  ),
  t(
    "Browser security",
    "XSS, CSRF, token storage",
    "How would you protect a web app against cross-site scripting?",
    "How would an attacker's script end up on the page in the first place?",
    "escape sanitize csp cookie httponly input inject",
  ),
  t(
    "Requirements and estimation",
    "Scoping, load, bottlenecks",
    "You are asked to design a link shortener. What do you need to know first, and what load would you plan for?",
    "How do those numbers change your design?",
    "reads writes latency qps storage ratio cache",
  ),
  t(
    "Partitioning",
    "Shard keys, hotspots, rebalancing",
    "How would you split a user database that no longer fits on one machine?",
    "What happens when one shard gets far more traffic than the rest?",
    "shard key hash hotspot rebalance consistent range",
  ),
  t(
    "Consistency",
    "Replication, quorum, user-visible effects",
    "When is eventual consistency acceptable, and when is it not?",
    "What would a user actually see during that delay?",
    "replica lag quorum strong leader conflict read",
  ),
  t(
    "Real-time delivery",
    "Fan-out, connections, ordering",
    "How would you design the feed for a social app?",
    "How do you handle an account with millions of followers?",
    "fan-out push pull websocket cache ordering hybrid",
  ),
  t(
    "Reliability",
    "Redundancy, failover, objectives",
    "How would you keep that system running if a whole region fails?",
    "What data could you lose during the switch?",
    "failover region replica rto rpo health traffic",
  ),
  t(
    "Delivery pipelines",
    "Stages, safety, speed",
    "Describe the path a code change should take from commit to production.",
    "What stops a bad change at each stage?",
    "test build artifact staging canary rollback gate",
  ),
  t(
    "Containers",
    "Isolation, images, scheduling",
    "What does a container give you that a virtual machine does not, and what does it cost?",
    "What does the kernel actually do to isolate it?",
    "namespace cgroup kernel image layer isolation overhead",
  ),
  t(
    "Observability",
    "Metrics, logs, traces, alerts",
    "How would you decide what to alert on for a new service?",
    "How do you keep that alert from firing when users are not affected?",
    "slo latency error symptom trace metric budget",
  ),
  t(
    "Infrastructure as code",
    "State, drift, review",
    "How do you manage infrastructure changes safely across a team?",
    "What do you do when reality no longer matches the code?",
    "state drift plan review module lock terraform",
  ),
  t(
    "Incident response",
    "Mitigation first, roles, learning",
    "Production is down and you are first on the scene. What do you do?",
    "When would you roll back rather than look for the cause?",
    "rollback mitigate communicate severity postmortem timeline cause",
  ),
  t(
    "Ownership",
    "Personal actions, obstacles, measurable result",
    "Tell me about a time you took on a problem nobody had asked you to solve.",
    "What did you personally do, as opposed to the team?",
    "i decided noticed result team shipped measured",
    "experience",
  ),
  t(
    "Disagreement",
    "Listening, evidence, commitment to the outcome",
    "Tell me about a time you disagreed with a technical decision. What happened?",
    "How did you try to understand the other side?",
    "listened data proposed agreed decision compromise outcome",
    "experience",
  ),
  t(
    "Learning from failure",
    "Honest account, root cause, lasting change",
    "Tell me about something you shipped that went wrong.",
    "What do you do differently today because of it?",
    "mistake cause fixed learned changed test customer",
    "experience",
  ),
  t(
    "Prioritisation",
    "Criteria, saying no, communicating",
    "Tell me about a time you had more work than you could finish. How did you choose?",
    "What did you decide not to do, and who did you tell?",
    "impact deadline cut stakeholder told urgent scope",
    "experience",
  ),
  t(
    "Helping others grow",
    "Specific support, adapting, outcome",
    "Tell me about someone you helped become better at their job.",
    "How did you know that it worked?",
    "mentor review paired feedback learned goal confidence",
    "experience",
  ),
];

const GENERIC_KEYWORDS = "because first measure test fail monitor user example data scale version limit".split(" ");

/** The bank's question for a skill, or a template so that any skill from a job posting can be asked about. */
export function scriptedTopic(skill: string): ScriptedTopic {
  return (
    BANK.find((topic) => topic.skill.toLowerCase() === skill.toLowerCase()) ?? {
      skill,
      kind: "scenario",
      focus: `Practical use of ${skill}: how it works, how it fails, and when not to use it`,
      question: `Walk me through a real problem in this job that you would solve with ${skill}, and how you would go about it.`,
      probe: `What tends to go wrong with ${skill} in production, and how would you notice?`,
      keywords: GENERIC_KEYWORDS,
    }
  );
}
