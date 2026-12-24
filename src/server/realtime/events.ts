import { z } from "zod";

/** The parts of OpenAI's Realtime server events this app relies on. Anything else is ignored. */
const contentPart = z.object({ type: z.string(), transcript: z.string().nullish(), text: z.string().nullish() });
const item = z.object({
  id: z.string().default(""),
  type: z.string(),
  role: z.string().optional(),
  name: z.string().optional(),
  call_id: z.string().optional(),
  arguments: z.string().optional(),
  content: z.array(contentPart).nullish(),
});
const response = z.object({
  id: z.string(),
  status: z.string().nullish(),
  metadata: z.record(z.string(), z.string()).nullish(),
  output: z.array(item).default([]),
});
const session = z.object({
  instructions: z.string().nullish(),
  tools: z.array(z.object({ name: z.string().optional() })).nullish(),
});

const eventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("session.created"), session }),
  z.object({ type: z.literal("session.updated"), session }),
  z.object({ type: z.literal("conversation.item.added"), item }),
  z.object({
    type: z.literal("conversation.item.input_audio_transcription.completed"),
    item_id: z.string(),
    transcript: z.string(),
  }),
  z.object({ type: z.literal("conversation.item.input_audio_transcription.failed"), item_id: z.string() }),
  z.object({
    type: z.literal("input_audio_buffer.speech_started"),
    item_id: z.string(),
    audio_start_ms: z.number(),
  }),
  z.object({ type: z.literal("input_audio_buffer.speech_stopped"), item_id: z.string(), audio_end_ms: z.number() }),
  z.object({ type: z.literal("input_audio_buffer.committed"), item_id: z.string() }),
  z.object({ type: z.literal("input_audio_buffer.cleared") }),
  z.object({ type: z.literal("output_audio_buffer.started") }),
  z.object({ type: z.literal("output_audio_buffer.stopped") }),
  z.object({ type: z.literal("output_audio_buffer.cleared") }),
  z.object({ type: z.literal("response.created"), response }),
  z.object({ type: z.literal("response.done"), response }),
  z.object({
    type: z.literal("error"),
    error: z.object({ type: z.string().nullish(), code: z.string().nullish(), event_id: z.string().nullish() }),
  }),
]);
export type RealtimeEvent = z.infer<typeof eventSchema>;
export type RealtimeResponse = z.infer<typeof response>;

/** Null for events this app has no use for, and for anything malformed. Never throws. */
export function parseRealtimeEvent(raw: string): RealtimeEvent | null {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return null;
  }
  return eventSchema.safeParse(json).data ?? null;
}

/** What was said out loud in a response, as far as it got. */
export const spokenText = ({ output }: RealtimeResponse): string =>
  output
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content ?? [])
    .map((part) => part.transcript ?? part.text ?? "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

export const functionCall = ({ output }: RealtimeResponse, name: string) =>
  output.find((o) => o.type === "function_call" && o.name === name && o.call_id);
