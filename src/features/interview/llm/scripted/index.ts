import type { InterviewLlm } from "@/features/interview/llm/port";
import {
  bandForScore,
  COMPETENCIES,
  competencyAverages,
  countedEvaluations,
  depthReached,
  overallScore,
} from "@/features/interview/domain/scoring";
import { countFillerWords, tokenize } from "@/features/interview/domain/telemetry";
import { depthLadder, expectedDepth } from "@/features/interview/domain/depth";
import { SCRIPTED_EVALUATOR, type Difficulty } from "@/features/interview/schemas";
import { scriptedTopic, type ScriptedTopic } from "./bank";
import { readRole } from "./roleReader";

/**
 * Offline stand-in for a hosted model, used by tests and by LLM_PROVIDERS=scripted.
 * Scores come from keyword coverage and answer length, so they are repeatable but shallow.
 */

const TRADEOFF_WORDS =
  /\b(trade-?offs?|however|depends|whereas|downside|cost|instead|alternatively|but|although|versus)\b/gi;

/** Short requests about the question itself. "I'm not sure" is an answer. */
const ASKS_ABOUT_QUESTION =
  /\b(repeat (that|the question)|say that again|rephrase|reword|clarify|what do you mean|(don't|do not|didn't) understand (the|your) question)\b/i;
const CLARIFICATION_MAX_WORDS = 25;

const CONCRETE = [
  "Could you give me one concrete example, and tell me what could go wrong with it?",
  "What part of that would you look at first, and why?",
];

/** Two ways to ask at each depth, so that practice and rewording don't repeat a question. */
function questionLadder({ skill, kind, question, probe }: ScriptedTopic): Record<Difficulty, string[]> {
  if (kind === "experience") {
    return {
      1: [question, `Can you think of another situation at work that shows ${skill.toLowerCase()}?`],
      2: [probe, "What was the hardest part for you personally, and why did you handle it that way?"],
      3: [
        "Looking back, what came of it, and what would you do differently now?",
        "What did it teach you that you would bring to this job?",
      ],
    };
  }
  return {
    1: [
      `In your own words, what is ${skill} about, and why does it matter in this kind of work?`,
      `If a new teammate had never come across ${skill}, how would you explain the main idea to them?`,
    ],
    2: [question, `Tell me how you would use ${skill} on a real project in this job, step by step.`],
    3: [probe, `When would you choose not to use what you know about ${skill}, and what would you do instead?`],
  };
}

const clamp = (value: number) => Math.max(1, Math.min(5, Math.round(value)));

export function createScriptedLlm(): InterviewLlm {
  const llm: InterviewLlm = {
    name: SCRIPTED_EVALUATOR,

    analyseRole: async (position) => readRole(position),

    async planTopics({ profile, practice, topicCount }) {
      const urgency = (skill: string) => {
        const place = practice?.skills.indexOf(skill) ?? -1;
        return place < 0 ? Infinity : place;
      };
      const ordered = [...profile.requirements].sort(
        (a, b) =>
          (practice ? Math.sign(urgency(a.skill) - urgency(b.skill)) || 0 : 0) ||
          Number(b.importance === "must") - Number(a.importance === "must"),
      );
      return Array.from({ length: topicCount }, (_, i) => {
        const { skill, importance } = ordered[i % ordered.length];
        const { kind, focus } = scriptedTopic(skill);
        return {
          title: i < ordered.length ? skill : `${skill} in practice`,
          skill,
          kind,
          focus,
          reason: importance === "must" ? `${skill} is essential for this role.` : `${skill} would help in this role.`,
        };
      });
    },

    async evaluate({ topic, answer }) {
      const words = tokenize(answer);
      const { keywords, focus } = scriptedTopic(topic.skill);
      const text = words.join(" ");
      const hits = keywords.filter((k) => text.includes(k));
      const tradeoffs = answer.match(TRADEOFF_WORDS)?.length ?? 0;
      const fillerRate = countFillerWords(answer) / Math.max(1, words.length);
      const length = Math.min(1, words.length / 60);

      const sentences = answer.match(/[^.!?]+[.!?]*/g) ?? [answer];
      const hitsIn = (s: string) => keywords.filter((k) => s.toLowerCase().includes(k)).length;
      const best = sentences.reduce((a, b) => (hitsIn(b) > hitsIn(a) ? b : a)).trim();
      const missing = keywords.filter((k) => !hits.includes(k)).slice(0, 2);

      const rubric = {
        depthScore: clamp(1 + hits.length * 0.7 + length),
        accuracyScore: clamp(1.5 + hits.length * 0.6 + length),
        clarityScore: clamp(2 + length * 2.5 - fillerRate * 15),
        tradeoffsScore: clamp(1 + tradeoffs + length),
        evidenceQuote: best.split(/\s+/).slice(0, 40).join(" "),
        feedback: hits.length
          ? `You brought in ${hits.slice(0, 3).join(", ")}, which is on target.${missing.length ? ` Next time, also explain where ${missing.join(" and ")} fit in.` : ""}`
          : `This stayed general. Name the mechanism involved, for example ${missing.join(" or ")}, and explain how it works.`,
        strongerAnswer: `A strong answer covers ${focus.charAt(0).toLowerCase()}${focus.slice(1)}. Expect to mention ${keywords.slice(0, 4).join(", ")}.`,
      };
      const clarification = words.length <= CLARIFICATION_MAX_WORDS && ASKS_ABOUT_QUESTION.test(answer);
      return { clarification, rubric, model: SCRIPTED_EVALUATOR, acknowledgement: "Thank you." };
    },

    /** The same keyword matching as during an interview, one answer at a time. */
    gradeAnswers: ({ answers, transcript, ...job }) =>
      Promise.all(
        answers.map((given) =>
          llm.evaluate({ ...job, ...given, transcript, followUps: { missing: null, thin: null, good: null } }),
        ),
      ),

    async askQuestion({ position, practice, mode, topic, difficulty, transcript }) {
      const earlier = [
        ...(practice?.previousQuestions ?? []),
        ...transcript.filter((l) => l.role === "AI").map((l) => l.content),
      ];
      const fresh = (options: string[]) =>
        options.find((text) => !earlier.some((q) => q.includes(text))) ?? options[options.length - 1];
      const ladder = questionLadder(scriptedTopic(topic.skill));
      const question = fresh(ladder[difficulty]);

      switch (mode) {
        case "opening":
          return transcript.length
            ? `Thank you, that's helpful to know. Let's start with ${topic.skill}. ${question}`
            : `Hi, thanks for joining me again to talk about the ${position.title} role. Let's start with ${topic.skill}. ${question}`;
        case "clarify":
          return `Of course, sorry that wasn't clear. Let me put it another way. ${question}`;
        case "follow_up":
          return `Thank you. Let's stay on that a little longer. ${fresh([...CONCRETE, ...ladder[difficulty]])}`;
        case "go_deeper":
          return `Thank you, that helps. I'd like to go a little deeper. ${question}`;
        case "prepare_topic":
          return `Let's move on to ${topic.skill}. ${question}`;
        case "next_topic":
          return `Thank you. Let's move on to ${topic.skill}. ${question}`;
      }
    },

    async synthesizeReport({ position, overallScore: score, evaluations }) {
      const counted = countedEvaluations(evaluations, position.level);
      const averages = competencyAverages(counted);
      const ranked = [...COMPETENCIES].sort((a, b) => averages[b.key] - averages[a.key]);
      const topics = [...new Set(counted.map((e) => e.topic))]
        .map((topic) => ({ topic, average: overallScore(counted.filter((e) => e.topic === topic)) }))
        .sort((a, b) => b.average - a.average);
      const [top, bottom] = [topics[0], topics[topics.length - 1]];
      const [best, worst] = [ranked[0], ranked[ranked.length - 1]];
      const ladder = depthLadder(position.round);
      const depths = [...new Set(evaluations.map((e) => e.skill))].map((skill) => ({
        skill,
        depth: depthReached(evaluations.filter((e) => e.skill === skill)),
      }));
      const solid = depths.filter((d) => d.depth >= expectedDepth(position.level)).map((d) => d.skill);
      const deepest = depths.reduce((a, b) => (b.depth > a.depth ? b : a));
      return {
        summary: [
          solid.length
            ? `You reached the depth expected at this level on ${solid.length} of the ${depths.length} skills covered: ${solid.join(", ")}.`
            : "None of the skills we covered reached the depth expected at this level yet.",
          deepest.depth
            ? `Your deepest answers were on ${deepest.skill}, at the ${ladder[deepest.depth].label.toLowerCase()} level.`
            : "The basics are the best place to start.",
          "This is one short practice interview, so take it as a guide to what to work on.",
        ].join(" "),
        verdictBand: bandForScore(score),
        strengths: [
          `${best.label} was your most consistent dimension, averaging ${averages[best.key]} out of 5.`,
          `${top.topic} was your strongest topic, averaging ${top.average} out of 5.`,
        ],
        weakAreas: [
          `${worst.label} held the score back, averaging ${averages[worst.key]} out of 5.`,
          ...(topics.length > 1
            ? [`${bottom.topic} was your weakest topic, averaging ${bottom.average} out of 5.`]
            : []),
        ],
        nextSteps: [
          `Revisit ${bottom.topic} and practise explaining the mechanism out loud in under two minutes.`,
          "For each design choice, name one alternative and say why you rejected it.",
          `Run another ${position.title} interview and compare the score for ${worst.label.toLowerCase()}.`,
        ],
      };
    },
  };
  return llm;
}
