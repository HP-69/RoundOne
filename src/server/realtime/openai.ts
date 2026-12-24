import WebSocket from "ws";
import { ConfigError, env } from "@/server/config/env";
import { ApiError } from "@/server/http/apiError";
import { log } from "@/server/observability/logger";
import { parseRealtimeEvent, type RealtimeEvent } from "./events";

export type Endpoint = { apiKey: string; baseUrl: string };

const TIMEOUT_MS = 12_000;
/** Long enough to place the call. The key never leaves this server, and a call outlives the key that made it. */
const SECRET_TTL_SECONDS = 60;
/** Proxies drop quiet connections. OpenAI does not answer pings, so nothing waits for a reply. */
const PING_MS = 20_000;

export function openAiEndpoint(): Endpoint {
  const { OPENAI_API_KEY: apiKey, OPENAI_BASE_URL: baseUrl = "https://api.openai.com/v1" } = env();
  if (!apiKey) throw new ConfigError("Live voice interviews need OPENAI_API_KEY in .env.");
  return { apiKey, baseUrl: baseUrl.replace(/\/$/, "") };
}

/** The server's own connection to a call: it hears every event and gives the orders. */
export type Sideband = {
  send(event: Record<string, unknown>): void;
  /** Events that arrived before the listener was set are delivered first. */
  listen(onEvent: (event: RealtimeEvent) => void, onClose: () => void): void;
  close(): void;
};

export type RealtimeCall = { callId: string; sdpAnswer: string; sideband: Sideband; hangUp(): Promise<void> };

type CallRequest = {
  sdpOffer: string;
  session: Record<string, unknown>;
  /** A stable, meaningless id for the person calling, which OpenAI asks for to handle abuse. */
  safetyId: string;
};

/**
 * Places the browser's call and joins it from this server before the browser hears back, so nobody can talk to a
 * model that is not under our control.
 *
 * The sideband only finds a call with the key that created it, so both use the short-lived secret. Calls made with a
 * secret have at times not been findable at all. The offer is still unanswered at that point, so the call is placed
 * once more with the API key itself. Either way the browser never sees a key.
 */
export async function placeCall(request: CallRequest, endpoint = openAiEndpoint()): Promise<RealtimeCall> {
  const secret = await mintSecret(request, endpoint);
  const call = await exchangeSdp(endpoint, secret, request, "secret");
  try {
    return { ...call, sideband: await joinCall(endpoint, secret, call.callId) };
  } catch (error) {
    log.warn("realtime.sideband_retry", { error });
    void call.hangUp();
  }
  const direct = await exchangeSdp(endpoint, endpoint.apiKey, request, "api_key");
  try {
    return { ...direct, sideband: await joinCall(endpoint, endpoint.apiKey, direct.callId) };
  } catch (error) {
    log.error("realtime.sideband_failed", { error });
    await direct.hangUp();
    throw new ApiError(502, "The voice service connected but we couldn't join the call. Try again.");
  }
}

async function request(endpoint: Endpoint, path: string, key: string, init: RequestInit): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${endpoint.baseUrl}${path}`, {
      method: "POST",
      ...init,
      headers: { Authorization: `Bearer ${key}`, ...init.headers },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (cause) {
    log.warn("realtime.unreachable", { path, error: cause });
    throw new ApiError(502, "The voice service isn't responding. Try again in a moment.");
  }
  if (response.ok) return response;
  const code = await response
    .json()
    .then((body) => String(body?.error?.code ?? body?.error?.type ?? "unknown"))
    .catch(() => "unknown");
  log.warn("realtime.refused", { path, status: response.status, code });
  if (response.status === 401 || response.status === 403)
    throw new ConfigError("OpenAI rejected OPENAI_API_KEY. Check that it is valid and may use the Realtime API.");
  if (code === "insufficient_quota") throw new ApiError(503, "The OpenAI account has run out of credit.");
  if (response.status === 429) throw new ApiError(503, "The voice service is busy. Wait a minute, then try again.");
  throw new ApiError(502, "The voice service refused the call. Check OPENAI_REALTIME_MODEL in .env, then try again.");
}

async function mintSecret({ session, safetyId }: CallRequest, endpoint: Endpoint): Promise<string> {
  const response = await request(endpoint, "/realtime/client_secrets", endpoint.apiKey, {
    headers: { "Content-Type": "application/json", "OpenAI-Safety-Identifier": safetyId },
    body: JSON.stringify({ expires_after: { anchor: "created_at", seconds: SECRET_TTL_SECONDS }, session }),
  });
  const { value } = (await response.json().catch(() => ({}))) as { value?: unknown };
  if (typeof value !== "string" || !value)
    throw new ApiError(502, "The voice service gave an unusable reply. Try again.");
  return value;
}

async function exchangeSdp(
  endpoint: Endpoint,
  key: string,
  { sdpOffer, session, safetyId }: CallRequest,
  kind: "secret" | "api_key",
) {
  let init: RequestInit;
  if (kind === "secret") {
    // The secret already carries the session settings.
    init = { headers: { "Content-Type": "application/sdp" }, body: sdpOffer };
  } else {
    const form = new FormData();
    form.set("sdp", sdpOffer);
    form.set("session", JSON.stringify(session));
    init = { headers: { "OpenAI-Safety-Identifier": safetyId }, body: form };
  }
  const response = await request(endpoint, "/realtime/calls", key, init);
  const callId = parseCallId(response.headers.get("Location"));
  if (!callId) throw new ApiError(502, "The voice service gave an unusable reply. Try again.");
  return {
    callId,
    sdpAnswer: await response.text(),
    hangUp: async () => {
      // The call may already be over, which is all we want.
      await request(endpoint, `/realtime/calls/${callId}/hangup`, key, {}).catch(() => undefined);
    },
  };
}

/** From a header such as "/v1/realtime/calls/rtc_123". */
export const parseCallId = (location: string | null): string | null =>
  /\/realtime\/calls\/([\w-]+)\/?(?:\?.*)?$/.exec(location ?? "")?.[1] ?? null;

function joinCall(endpoint: Endpoint, key: string, callId: string): Promise<Sideband> {
  const url = `${endpoint.baseUrl.replace(/^http/, "ws")}/realtime?call_id=${encodeURIComponent(callId)}`;
  const socket = new WebSocket(url, { headers: { Authorization: `Bearer ${key}` }, handshakeTimeout: TIMEOUT_MS });

  let onEvent: ((event: RealtimeEvent) => void) | undefined;
  let onClose: (() => void) | undefined;
  let closed = false;
  const early: RealtimeEvent[] = [];
  socket.on("message", (data) => {
    const event = parseRealtimeEvent(data.toString());
    if (!event) return;
    if (onEvent) onEvent(event);
    else early.push(event);
  });

  return new Promise((resolve, reject) => {
    const ping = setInterval(() => socket.readyState === WebSocket.OPEN && socket.ping(), PING_MS);
    socket.on("error", (error) => reject(error));
    socket.on("close", () => {
      clearInterval(ping);
      closed = true;
      onClose?.();
      reject(new Error("The sideband closed before it opened"));
    });
    socket.on("open", () =>
      resolve({
        send: (event) => {
          if (socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify(event));
        },
        listen: (eventListener, closeListener) => {
          onEvent = eventListener;
          onClose = closeListener;
          early.splice(0).forEach(eventListener);
          if (closed) closeListener();
        },
        close: () => socket.close(),
      }),
    );
  });
}
