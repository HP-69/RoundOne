import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { WebSocketServer, type WebSocket } from "ws";

export const API_KEY = "sk-test";
const SECRET = "ek_test";

type Request = { path: string; key: string; type: string; body: string };
type Sent = {
  type: string;
  session?: object;
  item?: { type: string; output?: string };
  response?: { metadata: { marker: string }; tool_choice: unknown };
};

const read = async (request: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks).toString();
};

/**
 * OpenAI's Realtime API as seen from our server, over real HTTP and WebSockets. The sideband only finds a call with
 * the key that created it, as reported by developers. It talks through an interview: every time it is asked to speak
 * it says a numbered line, and every reply is judged "good".
 */
export async function startFakeOpenAi({ secretCallsCanBeJoined = true } = {}) {
  const requests: Request[] = [];
  const events: Sent[] = [];
  const callKeys = new Map<string, string>();
  const sockets = new Set<WebSocket>();
  let ids = 0;

  const server = createServer(async (request, response) => {
    const path = request.url!;
    const key = request.headers.authorization!.replace("Bearer ", "");
    requests.push({ path, key, type: request.headers["content-type"] ?? "", body: await read(request) });
    if (path === "/v1/realtime/client_secrets") {
      response.writeHead(key === API_KEY ? 200 : 401, { "Content-Type": "application/json" });
      return response.end(JSON.stringify({ value: SECRET }));
    }
    if (path === "/v1/realtime/calls") {
      const id = `rtc_${++ids}`;
      callKeys.set(id, key);
      response.writeHead(201, { "Content-Type": "application/sdp", Location: `/v1/realtime/calls/${id}` });
      return response.end("v=0 answer");
    }
    if (path.endsWith("/hangup")) return response.writeHead(200).end();
    response.writeHead(404).end();
  });

  const sideband = new WebSocketServer({ noServer: true });
  server.on("upgrade", (request, socket, head) => {
    const id = new URL(request.url!, "http://x").searchParams.get("call_id")!;
    const key = request.headers.authorization!.replace("Bearer ", "");
    const found = callKeys.get(id) === key && (key !== SECRET || secretCallsCanBeJoined);
    if (!found) return socket.end("HTTP/1.1 404 Not Found\r\n\r\n");
    sideband.handleUpgrade(request, socket, head, (ws) => {
      sockets.add(ws);
      ws.on("close", () => sockets.delete(ws));
      converse(ws);
    });
  });

  function converse(ws: WebSocket) {
    const emit = (event: object) => ws.send(JSON.stringify(event));
    let lines = 0;
    const listen = () => {
      const item_id = `item_${++ids}`;
      emit({ type: "input_audio_buffer.speech_started", item_id, audio_start_ms: 1000 });
      emit({ type: "input_audio_buffer.speech_stopped", item_id, audio_end_ms: 4000 });
      emit({ type: "input_audio_buffer.committed", item_id });
      emit({
        type: "conversation.item.input_audio_transcription.completed",
        item_id,
        transcript: `Um, my reply ${lines}.`,
      });
    };
    ws.on("message", (data) => {
      const event = JSON.parse(data.toString()) as Sent;
      events.push(event);
      if (event.type === "session.update") {
        emit({ type: "session.updated", session: event.session });
        emit({ type: "input_audio_buffer.cleared" });
      }
      if (event.type === "conversation.item.create") emit({ type: "conversation.item.added", item: event.item });
      if (event.type !== "response.create") return;
      const id = `resp_${++ids}`;
      const { metadata, tool_choice } = event.response!;
      emit({ type: "response.created", response: { id, metadata, output: [] } });
      const speaks = tool_choice === "none";
      const output = speaks
        ? { type: "message", content: [{ type: "output_audio", transcript: `Line ${++lines}?` }] }
        : {
            type: "function_call",
            name: "assess_reply",
            call_id: `call_${id}`,
            arguments: JSON.stringify({ kind: "answer", solidity: "good" }),
          };
      if (speaks) emit({ type: "output_audio_buffer.started" });
      emit({ type: "response.done", response: { id, status: "completed", output: [output] } });
      if (!speaks) return;
      emit({ type: "output_audio_buffer.stopped" });
      listen();
    });
  }

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  return {
    endpoint: { apiKey: API_KEY, baseUrl: `http://127.0.0.1:${port}/v1` },
    requests,
    events,
    close: () => {
      sockets.forEach((ws) => ws.terminate());
      server.close();
    },
  };
}
