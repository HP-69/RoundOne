import type { InterviewLlm } from "@/features/interview/llm/port";
import { bandForScore, COMPETENCIES, competencyAverages, overallScore } from "@/features/interview/domain/scoring";
import { DOMAINS, SCRIPTED_EVALUATOR, type Domain, type Topic } from "@/features/interview/schemas";
import { countFillerWords, tokenize } from "@/features/interview/domain/telemetry";

/**
 * Offline stand-in for Gemini, used by tests and by LLM_PROVIDER=scripted.
 * Scores come from keyword coverage and answer length, so they are repeatable but shallow.
 */

type ScriptedTopic = Topic & { question: string; probe: string; keywords: string[] };

const t = (title: string, focus: string, question: string, probe: string, keywords: string): ScriptedTopic => ({
  title, focus, question, probe, keywords: keywords.split(" "),
});

const BANK: Record<Domain, ScriptedTopic[]> = {
  backend: [
    t("API design", "Resource modelling, idempotency, pagination, versioning", "How would you design an API endpoint that creates a payment, so that a client can safely retry it?", "What exactly happens on the server when the same request arrives twice?", "idempotency key retry unique status transaction duplicate"),
    t("Database indexing", "B-trees, selectivity, composite indexes, write cost", "A query on a large orders table has become slow. Walk me through how you would find and fix the cause.", "How does the database actually use an index to answer that query?", "index explain scan selectivity composite b-tree write"),
    t("Caching", "Invalidation, TTLs, stampedes, consistency", "Where would you add a cache in a read-heavy service, and how would you keep it correct?", "What happens at the moment a very popular key expires?", "ttl invalidation stale redis stampede eviction consistency"),
    t("Message queues", "Delivery guarantees, ordering, dead letters, backpressure", "When would you put a queue between two services, and what new problems does that create?", "How does your consumer cope with receiving the same message more than once?", "at-least-once duplicate idempotent dead-letter ordering backpressure consumer"),
    t("Failure handling", "Timeouts, retries, circuit breakers, degradation", "One of your downstream dependencies starts responding very slowly. What happens to your service, and what do you do about it?", "Which specific mechanism stops that slowness from spreading?", "timeout retry backoff circuit jitter degrade pool"),
  ],
  dsa: [
    t("Hash maps", "Hashing, collisions, amortised cost", "How does a hash map work, and when would you avoid using one?", "What happens to lookups as more keys collide?", "hash bucket collision resize load constant order"),
    t("Two pointers and windows", "Invariants, when the pattern applies", "Describe how you would find the longest substring without repeating characters.", "What invariant does your window maintain as it moves?", "window pointer set linear left right invariant"),
    t("Trees and traversal", "BFS and DFS, recursion, balance", "How would you check whether a binary tree is a valid search tree?", "Why is comparing each node only with its children not enough?", "range min max recursion inorder bound stack"),
    t("Graphs", "Representations, shortest path, cycles", "How would you find an order in which to run tasks that depend on each other?", "How does your approach detect that no valid order exists?", "topological cycle indegree queue dfs edges vertices"),
    t("Dynamic programming", "Subproblems, recurrence, memory reduction", "Explain how you would compute the fewest coins needed to make an amount.", "What is the recurrence, in words?", "subproblem recurrence memo table base greedy state"),
  ],
  frontend: [
    t("Rendering", "Reconciliation, avoiding wasted work", "A page with a long list feels sluggish while typing in a filter box. How do you find out why?", "What work is the browser or framework doing on each key press?", "profiler render memo virtual debounce layout main"),
    t("State management", "Local, shared and server state", "How do you decide where a piece of state should live?", "What goes wrong when server data is copied into client state?", "local lift context server cache derived stale"),
    t("Web performance", "Loading metrics, bundles, images", "How would you make a slow first page load faster?", "Which metric would you move first, and what drives it?", "lcp bundle split lazy image cdn preload"),
    t("Accessibility", "Semantics, keyboard, focus", "How would you build a modal dialog that works for everyone?", "What should happen to keyboard focus as it opens and closes?", "focus trap keyboard aria escape label dialog"),
    t("Browser security", "XSS, CSRF, token storage", "How would you protect a web app against cross-site scripting?", "How would an attacker's script end up on the page in the first place?", "escape sanitize csp cookie httponly input inject"),
  ],
  system_design: [
    t("Requirements and estimation", "Scoping, load, bottlenecks", "You are asked to design a link shortener. What do you need to know first, and what load would you plan for?", "How do those numbers change your design?", "reads writes latency qps storage ratio cache"),
    t("Partitioning", "Shard keys, hotspots, rebalancing", "How would you split a user database that no longer fits on one machine?", "What happens when one shard gets far more traffic than the rest?", "shard key hash hotspot rebalance consistent range"),
    t("Consistency", "Replication, quorum, user-visible effects", "When is eventual consistency acceptable, and when is it not?", "What would a user actually see during that delay?", "replica lag quorum strong leader conflict read"),
    t("Real-time delivery", "Fan-out, connections, ordering", "How would you design the feed for a social app?", "How do you handle an account with millions of followers?", "fan-out push pull websocket cache ordering hybrid"),
    t("Reliability", "Redundancy, failover, objectives", "How would you keep that system running if a whole region fails?", "What data could you lose during the switch?", "failover region replica rto rpo health traffic"),
  ],
  devops: [
    t("Delivery pipelines", "Stages, safety, speed", "Describe the path a code change should take from commit to production.", "What stops a bad change at each stage?", "test build artifact staging canary rollback gate"),
    t("Containers", "Isolation, images, scheduling", "What does a container give you that a virtual machine does not, and what does it cost?", "What does the kernel actually do to isolate it?", "namespace cgroup kernel image layer isolation overhead"),
    t("Observability", "Metrics, logs, traces, alerts", "How would you decide what to alert on for a new service?", "How do you keep that alert from firing when users are not affected?", "slo latency error symptom trace metric budget"),
    t("Infrastructure as code", "State, drift, review", "How do you manage infrastructure changes safely across a team?", "What do you do when reality no longer matches the code?", "state drift plan review module lock terraform"),
    t("Incident response", "Mitigation first, roles, learning", "Production is down and you are first on the scene. What do you do?", "When would you roll back rather than look for the cause?", "rollback mitigate communicate severity postmortem timeline cause"),
  ],
};

const TRADEOFF_WORDS = /\b(trade-?offs?|however|depends|whereas|downside|cost|instead|alternatively|but|although|versus)\b/gi;

const clamp = (value: number) => Math.max(1, Math.min(5, Math.round(value)));
const find = (domain: Domain, title: string) => BANK[domain].find((topic) => topic.title === title) ?? BANK[domain][0];

export function createScriptedLlm(): InterviewLlm {
  return {
    name: SCRIPTED_EVALUATOR,

    async planTopics({ domain }) {
      return BANK[domain].map(({ title, focus }) => ({ title, focus }));
    },

    async evaluate({ domain, topic, answer }) {
      const words = tokenize(answer);
      const { keywords } = find(domain, topic.title);
      const text = words.join(" ");
      const hits = keywords.filter((k) => text.includes(k));
      const tradeoffs = answer.match(TRADEOFF_WORDS)?.length ?? 0;
      const fillerRate = countFillerWords(answer) / Math.max(1, words.length);
      const length = Math.min(1, words.length / 60);

      const sentences = answer.match(/[^.!?]+[.!?]*/g) ?? [answer];
      const hitsIn = (s: string) => keywords.filter((k) => s.toLowerCase().includes(k)).length;
      const best = sentences.reduce((a, b) => (hitsIn(b) > hitsIn(a) ? b : a)).trim();
      const missing = keywords.filter((k) => !hits.includes(k)).slice(0, 2);

      return {
        depthScore: clamp(1 + hits.length * 0.7 + length),
        accuracyScore: clamp(1.5 + hits.length * 0.6 + length),
        clarityScore: clamp(2 + length * 2.5 - fillerRate * 15),
        tradeoffsScore: clamp(1 + tradeoffs + length),
        evidenceQuote: best.split(/\s+/).slice(0, 40).join(" "),
        feedback: hits.length
          ? `You brought in ${hits.slice(0, 3).join(", ")}, which is on target.${missing.length ? ` Next time, also explain where ${missing.join(" and ")} fit in.` : ""}`
          : `This stayed general. Name the mechanism involved, for example ${missing.join(" or ")}, and explain how it works.`,
      };
    },

    async askQuestion({ mode, domain, topic, transcript }) {
      const { question, probe } = find(domain, topic.title);
      if (mode === "opening") return `Hi, thanks for joining. Let's start with ${topic.title}. ${question}`;
      const probed = transcript.some((line) => line.role === "AI" && line.content.includes(probe));
      if (mode === "follow_up" && probed) return "Can you make that concrete? Give me one real example, and tell me what could go wrong with it.";
      if (mode === "follow_up") return `Let's stay on that a little longer. ${probe}`;
      return `Thanks. Let's move on to ${topic.title}. ${question}`;
    },

    async synthesizeReport({ domain, overallScore: score, evaluations }) {
      const averages = competencyAverages(evaluations);
      const ranked = [...COMPETENCIES].sort((a, b) => averages[b.key] - averages[a.key]);
      const topics = [...new Set(evaluations.map((e) => e.topic))]
        .map((topic) => ({ topic, average: overallScore(evaluations.filter((e) => e.topic === topic)) }))
        .sort((a, b) => b.average - a.average);
      const [top, bottom] = [topics[0], topics[topics.length - 1]];
      const [best, worst] = [ranked[0], ranked[ranked.length - 1]];
      return {
        verdictBand: bandForScore(score),
        strengths: [
          `${best.label} was your most consistent dimension, averaging ${averages[best.key]} out of 5.`,
          `${top.topic} was your strongest topic, averaging ${top.average} out of 5.`,
        ],
        weakAreas: [
          `${worst.label} held the score back, averaging ${averages[worst.key]} out of 5.`,
          ...(topics.length > 1 ? [`${bottom.topic} was your weakest topic, averaging ${bottom.average} out of 5.`] : []),
        ],
        nextSteps: [
          `Revisit ${bottom.topic} and practise explaining the mechanism out loud in under two minutes.`,
          "For each design choice, name one alternative and say why you rejected it.",
          `Run another ${DOMAINS[domain].label} interview and compare the score for ${worst.label.toLowerCase()}.`,
        ],
      };
    },
  };
}
