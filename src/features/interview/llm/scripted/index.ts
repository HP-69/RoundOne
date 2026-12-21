import type { InterviewLlm } from "@/features/interview/llm/port";
import { bandForScore, COMPETENCIES, competencyAverages, overallScore } from "@/features/interview/domain/scoring";
import { countFillerWords, tokenize } from "@/features/interview/domain/telemetry";
import { SCRIPTED_EVALUATOR } from "@/features/interview/schemas";
import { scriptedTopic } from "./bank";
import { readRole } from "./roleReader";

/**
 * Offline stand-in for a hosted model, used by tests and by LLM_PROVIDERS=scripted.
 * Scores come from keyword coverage and answer length, so they are repeatable but shallow.
 */

const TRADEOFF_WORDS =
  /\b(trade-?offs?|however|depends|whereas|downside|cost|instead|alternatively|but|although|versus)\b/gi;

const clamp = (value: number) => Math.max(1, Math.min(5, Math.round(value)));

export function createScriptedLlm(): InterviewLlm {
  return {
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
      return { rubric, model: SCRIPTED_EVALUATOR };
    },

    async askQuestion({ position, practice, mode, topic, transcript }) {
      const { question, probe } = scriptedTopic(topic.skill);
      const earlier = [
        ...(practice?.previousQuestions ?? []),
        ...transcript.filter((l) => l.role === "AI").map((l) => l.content),
      ];
      const asked = (text: string) => earlier.some((q) => q.includes(text));
      const anotherAngle = `When would you choose not to use what you know about ${topic.skill}, and what would you do instead?`;
      if (mode === "follow_up" && !asked(probe)) return `Let's stay on that a little longer. ${probe}`;
      if (mode === "follow_up")
        return "Can you make that concrete? Give me one real example, and tell me what could go wrong with it.";
      if (mode === "opening")
        return `Hi, thanks for joining me to talk about the ${position.title} role. Let's start with ${topic.skill}. ${asked(question) ? anotherAngle : question}`;
      // More topics than requirements: come back to the skill from another angle.
      if (asked(question)) return `Let's go back to ${topic.skill}. ${anotherAngle}`;
      return `Thanks. Let's move on to ${topic.skill}. ${question}`;
    },

    async synthesizeReport({ position, overallScore: score, evaluations }) {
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
}
