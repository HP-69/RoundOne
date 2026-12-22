import { z } from "zod";

/** What a candidate's public GitHub says about their work. Everything in it was written by them, so it is untrusted. */
export const repoBriefSchema = z.object({
  name: z.string(),
  url: z.string(),
  description: z.string(),
  stars: z.number().int(),
  updatedAt: z.string(),
  /** Languages and topics, most used first. */
  stack: z.array(z.string()),
  /** Architecture and techniques the README claims, such as "B+ tree". */
  patterns: z.array(z.string()),
  /** README sentences specific enough to ask about, word for word. */
  highlights: z.array(z.string()),
  readmeExcerpt: z.string(),
});
export type RepoBrief = z.infer<typeof repoBriefSchema>;

export const githubBriefSchema = z.object({
  username: z.string(),
  name: z.string(),
  bio: z.string(),
  profileUrl: z.string(),
  languages: z.array(z.string()),
  repos: z.array(repoBriefSchema),
});
export type GithubBrief = z.infer<typeof githubBriefSchema>;

const USERNAME = /^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i;

/** Accepts "name", "@name", or a profile or repository URL. Null for anything else, so no other host is ever contacted. */
export function parseGithubUsername(input: string): string | null {
  const text = input.trim();
  const url = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#\s]+)(?:[/?#]\S*)?$/i.exec(text);
  const name = url ? url[1] : text.replace(/^@/, "");
  return USERNAME.test(name) ? name : null;
}

/** The brief as plain text for a prompt. Callers must wrap it in <github> tags, because the candidate wrote it. */
export function describeGithub(brief: GithubBrief): string {
  return (
    brief.repos
      .map((repo) =>
        [
          `Repository ${repo.name}: ${repo.description || "no description"}`,
          repo.stack.length && `  Stack: ${repo.stack.join(", ")}`,
          repo.patterns.length && `  Claims to use: ${repo.patterns.join(", ")}`,
          ...repo.highlights.map((line) => `  README: "${line}"`),
        ]
          .filter(Boolean)
          .join("\n"),
      )
      .join("\n")
      // Nothing in a README can close the tag around it.
      .replace(/[<>]/g, "")
  );
}

const MIN_NAME_CHARS = 3;

/** Whether a repository was talked about. Speech has no hyphens or capitals, so "nano-db" matches "Nano DB". */
export function mentionsRepo(transcript: string, repoName: string): boolean {
  const name = repoName.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  if (name.length < MIN_NAME_CHARS) return false;
  const words = transcript.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.some((_, start) => {
    let joined = "";
    for (let i = start; i < words.length && joined.length < name.length; i++) joined += words[i];
    return joined === name;
  });
}
