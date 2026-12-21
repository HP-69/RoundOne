import type { SpeechMetrics } from "@/features/interview/schemas";

/** Words that make a following "like" a verb or comparison, not a filler. */
const LIKE_IS_MEANINGFUL_AFTER = new Set(
  `would i'd you'd we'd they'd he'd she'd it'd look looks looked looking feel feels felt sound sounds sounded
  seem seems something anything nothing things stuff act acts behave behaves work works is are was were
  more much just don't didn't doesn't do did people i we you they users also really`.split(/\s+/),
);

/** Words that make a following "you know" a real clause ("do you know", "if you know"). */
const YOU_KNOW_IS_MEANINGFUL_AFTER = new Set([
  "do",
  "did",
  "if",
  "when",
  "once",
  "as",
  "that",
  "because",
  "unless",
  "since",
]);

export function tokenize(text: string): string[] {
  return (
    text
      .toLowerCase()
      .replace(/[’‘]/g, "'")
      .match(/[\p{L}\p{N}]+(?:['.-][\p{L}\p{N}]+)*/gu) ?? []
  );
}

export const countWords = (text: string) => tokenize(text).length;

export function countFillerWords(text: string): number {
  // Pauses are punctuated by the transcriber, so ", like" is a filler whatever came before it.
  // Starting a new token run at each comma means the previous word no longer excuses it.
  return text.split(/[,;:.!?…]+\s/).reduce((sum, phrase) => sum + countFillersInPhrase(tokenize(phrase)), 0);
}

function countFillersInPhrase(words: string[]): number {
  return words.filter((word, i) => {
    const previous = words[i - 1] ?? "";
    if (/^(u+m+|u+h+|uhm+)$/.test(word)) return true;
    if (word === "like") return !LIKE_IS_MEANINGFUL_AFTER.has(previous);
    return word === "you" && words[i + 1] === "know" && !YOU_KNOW_IS_MEANINGFUL_AFTER.has(previous);
  }).length;
}

export type AnswerTelemetry = {
  wordCount: number;
  fillerWordCount: number;
  durationMs: number | null;
  responseLatencyMs: number | null;
};

export function wordsPerMinute(wordCount: number, durationMs: number | null): number | null {
  // Under a second of speech the rate is noise.
  if (!durationMs || durationMs < 1000) return null;
  return Math.round((wordCount / durationMs) * 60_000);
}

export function aggregateSpeech(answers: AnswerTelemetry[]): SpeechMetrics {
  const spoken = answers.filter((a) => a.durationMs !== null && a.durationMs >= 1000);
  const words = spoken.reduce((sum, a) => sum + a.wordCount, 0);
  const duration = spoken.reduce((sum, a) => sum + (a.durationMs ?? 0), 0);
  const latencies = answers.flatMap((a) => (a.responseLatencyMs === null ? [] : [a.responseLatencyMs]));
  return {
    avgWpm: wordsPerMinute(words, duration),
    totalFillerWords: answers.reduce((sum, a) => sum + a.fillerWordCount, 0),
    avgResponseLatencyMs: latencies.length ? Math.round(latencies.reduce((a, b) => a + b, 0) / latencies.length) : null,
  };
}
