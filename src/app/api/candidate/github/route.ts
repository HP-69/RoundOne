import { z } from "zod";
import { githubBriefFor, requireGithubUsername } from "@/lib/githubContext";
import { enforceRateLimit } from "@/server/http/rateLimit";
import { parseBody, respond } from "@/server/http/respond";

const requestSchema = z.object({ profile: z.string().trim().min(1).max(200) });

/** Reads a public GitHub profile, so the candidate can see what the interviewer will know. */
export function POST(request: Request) {
  return respond(async () => {
    const { profile } = await parseBody(request, requestSchema);
    const username = requireGithubUsername(profile);
    await enforceRateLimit("github");
    return githubBriefFor(username);
  });
}
