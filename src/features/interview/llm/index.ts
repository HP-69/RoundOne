import { isDemoMode } from "@/server/config/env";
import { createGenerator } from "@/server/llm/generator";
import { configuredModels } from "@/server/llm/registry";
import { createAiInterviewer } from "./aiInterviewer";
import type { InterviewLlm } from "./port";
import { createScriptedLlm } from "./scripted";

let cached: InterviewLlm | undefined;

/** The interviewer this deployment is configured for. Cached so model cooldowns survive between requests. */
export function getInterviewer(): InterviewLlm {
  if (cached) return cached;
  if (isDemoMode()) return (cached = createScriptedLlm());
  const models = configuredModels();
  return (cached = createAiInterviewer(createGenerator(models), models.map((m) => m.id).join(", ")));
}
