import { describe, expect, it } from "vitest";
import { functionCall, parseRealtimeEvent, spokenText, type RealtimeResponse } from "@/server/realtime/events";
import { parseCallId } from "@/server/realtime/openai";

const parse = (event: unknown) => parseRealtimeEvent(JSON.stringify(event));
/** The example from OpenAI's reference, trimmed. */
const DONE = {
  type: "response.done",
  event_id: "event_1",
  response: {
    object: "realtime.response",
    id: "resp_1",
    status: "completed",
    status_details: null,
    output: [
      {
        id: "item_1",
        type: "message",
        status: "completed",
        role: "assistant",
        content: [{ type: "output_audio", transcript: "Loud and  clear!" }],
      },
    ],
    usage: { total_tokens: 253 },
    metadata: null,
  },
};
const responseOf = (event: unknown) => (parse(event) as { response: RealtimeResponse }).response;

describe("sideband event parser", () => {
  it("reads what was said, ignoring fields it has no use for", () => {
    const response = responseOf(DONE);
    expect(response).toMatchObject({ id: "resp_1", status: "completed", metadata: null });
    expect(spokenText(response)).toBe("Loud and clear!");
    expect(functionCall(response, "assess_reply")).toBeUndefined();
  });

  it("finds a function call by name", () => {
    const call = { id: "i", type: "function_call", name: "assess_reply", call_id: "call_1", arguments: "{}" };
    const response = responseOf({ ...DONE, response: { ...DONE.response, output: [call] } });
    expect(functionCall(response, "assess_reply")).toMatchObject({ call_id: "call_1", arguments: "{}" });
    expect(functionCall(response, "other")).toBeUndefined();
    expect(spokenText(response)).toBe("");
  });

  it("reads candidate transcripts and speech timings", () => {
    expect(
      parse({
        type: "conversation.item.input_audio_transcription.completed",
        item_id: "a",
        content_index: 0,
        transcript: "Um, hi",
      }),
    ).toEqual({ type: "conversation.item.input_audio_transcription.completed", item_id: "a", transcript: "Um, hi" });
    expect(parse({ type: "input_audio_buffer.speech_started", audio_start_ms: 1000, item_id: "a" })).toMatchObject({
      audio_start_ms: 1000,
    });
  });

  it.each([
    ["audio it doesn't need", JSON.stringify({ type: "response.output_audio.delta", delta: "AAAA" })],
    ["a known event with missing fields", JSON.stringify({ type: "input_audio_buffer.committed" })],
    ["broken JSON", "{"],
    ["JSON that isn't an event", "null"],
  ])("returns null for %s", (_, raw) => expect(parseRealtimeEvent(raw)).toBeNull());
});

it.each([
  ["/v1/realtime/calls/rtc_u1_9c65", "rtc_u1_9c65"],
  ["https://api.openai.com/v1/realtime/calls/rtc_1?x=1", "rtc_1"],
  ["/v1/realtime/calls/", null],
  ["/somewhere/else", null],
  [null, null],
])("takes the call id from %s", (location, id) => expect(parseCallId(location)).toBe(id));
