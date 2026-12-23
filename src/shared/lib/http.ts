export class RequestError extends Error {
  override readonly name = "RequestError";

  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** GET without a body, POST with one. */
export function requestJson<T>(url: string, body?: unknown): Promise<T> {
  if (body === undefined) return send(url);
  return send(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export function uploadFile<T>(url: string, file: File): Promise<T> {
  const body = new FormData();
  body.set("file", file);
  return send(url, { method: "POST", body });
}

export const deleteResource = (url: string) => send<unknown>(url, { method: "DELETE" });

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new RequestError(0, "Can't reach the server. Check your connection and try again.");
  }
  const data = await response.json().catch(() => null);
  if (!response.ok)
    throw new RequestError(response.status, data?.error ?? "The server returned an unexpected response.");
  return data as T;
}
