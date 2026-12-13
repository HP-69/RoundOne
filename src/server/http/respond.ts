import { ApiError as GeminiApiError } from "@google/genai";
import { z } from "zod";
import { ConfigError } from "@/server/config/env";

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
  }
}

/** Runs a route handler and turns every failure into `{ error }` JSON with a useful status. */
export async function respond(handler: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await handler());
  } catch (error) {
    const { status, message } = describeError(error);
    if (status >= 500) console.error(error);
    return Response.json({ error: message }, { status });
  }
}

function describeError(error: unknown): { status: number; message: string } {
  if (error instanceof ApiError) return { status: error.status, message: error.message };
  if (error instanceof ConfigError) return { status: 503, message: error.message };
  if (error instanceof GeminiApiError) {
    if (error.status === 429) return { status: 503, message: "Gemini's rate limit was reached. Wait a minute, then try again." };
    if ([400, 401, 403].includes(error.status)) return { status: 502, message: "Gemini rejected the request. Check GEMINI_API_KEY and GEMINI_MODEL." };
    return { status: 502, message: "Gemini is not responding properly. Try again in a moment." };
  }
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
