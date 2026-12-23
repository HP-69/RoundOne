import type { SessionView } from "@/features/interview/schemas";
import { mentionsRepo } from "@/lib/githubBrief";

/** Which of the candidate's projects came up, found by name in what either side said. */
export const projectCoverage = ({ repos, messages }: Pick<SessionView, "repos" | "messages">) =>
  repos.map((repo) => ({ ...repo, discussed: messages.some((m) => mentionsRepo(m.content, repo.name)) }));
