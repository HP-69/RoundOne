import type { SpeechTiming } from "@/features/interview/schemas";

/** The parts of a Deepgram `Results` message this app uses. */
export type SttResult = {
  is_final?: boolean;
  speech_final?: boolean;
  channel: { alternatives: { transcript: string; words: { start: number; end: number }[] }[] };
};

export type TranscriptState = {
  /** Utterances Deepgram has closed with speech_final. */
  locked: string;
  /** Finalised segments of the utterance still being spoken. */
  segment: string;
  /** Latest guess for audio that is not final yet. */
  interim: string;
  /** Seconds from the start of the audio stream. */
  firstWordStart: number | null;
  lastWordEnd: number | null;
};

export const emptyTranscript: TranscriptState = {
  locked: "",
  segment: "",
  interim: "",
  firstWordStart: null,
  lastWordEnd: null,
};

const join = (...parts: string[]) =>
  parts
    .map((p) => p.trim())
    .filter(Boolean)
    .join(" ");

export function applyResult(state: TranscriptState, result: SttResult): TranscriptState {
  const best = result.channel.alternatives[0];
  const text = best?.transcript ?? "";
  if (!result.is_final) return { ...state, interim: text };

  const segment = join(state.segment, text);
  const words = best?.words ?? [];
  return {
    locked: result.speech_final ? join(state.locked, segment) : state.locked,
    segment: result.speech_final ? "" : segment,
    interim: "",
    firstWordStart: state.firstWordStart ?? words[0]?.start ?? null,
    lastWordEnd: words.at(-1)?.end ?? state.lastWordEnd,
  };
}

export const fullText = (state: TranscriptState) => join(state.locked, state.segment, state.interim);

/** Both clock arguments are milliseconds on the same clock. */
export function speechTiming(
  state: TranscriptState,
  audioStartedAt: number,
  questionEndedAt: number,
): SpeechTiming | undefined {
  if (state.firstWordStart === null || state.lastWordEnd === null) return undefined;
  return {
    durationMs: Math.max(0, Math.round((state.lastWordEnd - state.firstWordStart) * 1000)),
    responseLatencyMs: Math.max(0, Math.round(audioStartedAt + state.firstWordStart * 1000 - questionEndedAt)),
  };
}
