import type { SessionView, StartRequest, TurnRequest } from "@/features/interview/schemas";

export class RequestError extends Error {
  override readonly name = "RequestError";

  constructor(readonly status: number, message: string) {
    super(message);
  }
}

export async function requestJson<T>(url: string, body?: unknown): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, body === undefined ? undefined : {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new RequestError(0, "Can't reach the server. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new RequestError(response.status, data?.error ?? "The server returned an unexpected response.");
  return data as T;
}

export const startInterview = (body: StartRequest) => requestJson<SessionView>("/api/interview/start", body);
export const sendTurn = (body: TurnRequest) => requestJson<SessionView>("/api/interview/turn", body);
export const fetchSession = (id: string) => requestJson<SessionView>(`/api/interview/${id}`);
