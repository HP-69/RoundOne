import { DeepgramClient } from "@deepgram/sdk";
import { ConfigError, env } from "@/server/config/env";
import { ApiError } from "@/server/http/apiError";

/** Only has to outlive the WebSocket handshake; an open stream is not cut off when it expires. */
const TOKEN_TTL_SECONDS = 30;

/** Exchanges the server's API key for a short-lived token the browser can stream with. */
export async function mintStreamingToken(): Promise<{ accessToken: string }> {
  const apiKey = env().DEEPGRAM_API_KEY;
  if (!apiKey) throw new ConfigError("Voice answers need DEEPGRAM_API_KEY in .env.");
  try {
    const { access_token } = await new DeepgramClient({ apiKey }).auth.v1.tokens.grant({
      ttl_seconds: TOKEN_TTL_SECONDS,
    });
    return { accessToken: access_token };
  } catch (error) {
    console.error("Deepgram token grant failed:", error);
    throw new ApiError(
      502,
      "Deepgram refused to start a session. Check that DEEPGRAM_API_KEY is valid and has Member permission.",
    );
  }
}
