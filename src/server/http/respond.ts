import { z } from "zod";
import { ApiError } from "./apiError";
import { ConfigError } from "@/server/config/env";
import { ModelError, type ModelErrorKind } from "@/server/llm/types";
import { log } from "@/server/observability/logger";
import { withRequestId } from "@/server/observability/requestContext";

/** Runs a route handler and sends its result as JSON, turning every failure into `{ error }` JSON with a useful status. */
export async function respond(handler: () => Promise<unknown>): Promise<Response> {
  const requestId = crypto.randomUUID();
  const response = await withRequestId(requestId, () => handle(handler));
  // Lets a report from a user be matched to the server logs.
  response.headers.set("X-Request-Id", requestId);
  return response;
}

async function handle(handler: () => Promise<unknown>): Promise<Response> {
  try {
    const result = await handler();
    return result instanceof Response ? result : Response.json(result);
  } catch (error) {
    const { status, message } = describeError(error);
    const headers = error instanceof ApiError ? error.headers : undefined;
    if (status >= 500) log.error("request.failed", { status, error });
    return Response.json({ error: message }, { status, headers });
  }
}

const MODEL_FAILURES: Record<ModelErrorKind, { status: number; message: string }> = {
  rate_limited: { status: 503, message: "The free AI quota is used up for the moment. Wait a minute, then try again." },
  rejected: {
    status: 502,
    message: "The AI provider rejected the request. Check the API keys and model names in .env.",
  },
  unavailable: { status: 502, message: "The AI provider isn't responding. Try again in a moment." },
  bad_output: { status: 502, message: "The AI gave an unusable reply. Try again." },
};

function describeError(error: unknown): { status: number; message: string } {
  if (error instanceof ApiError) return { status: error.status, message: error.message };
  if (error instanceof ConfigError) return { status: 503, message: error.message };
  if (error instanceof ModelError) return MODEL_FAILURES[error.kind];
  return { status: 500, message: "Something went wrong on the server. Your progress is saved, so you can try again." };
}

export async function parseBody<T>(request: Request, schema: z.ZodType<T>): Promise<T> {
  const body: unknown = await request.json().catch(() => {
    throw new ApiError(400, "Request body is not valid JSON");
  });
  const result = schema.safeParse(body);
  if (!result.success) throw new ApiError(400, z.prettifyError(result.error));
  return result.data;
}
