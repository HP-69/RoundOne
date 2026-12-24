import type { Position } from "@/features/position/schemas";

/** Written here rather than by a model, so the interview opens the same way every time and without a wait. */
export function introductionFor({ title, company, resume }: Position): string {
  const role = company ? `${title} role at ${company}` : `${title} role`;
  return [
    `Hi, thank you for making the time today. I'll be your interviewer for the ${role}.`,
    "We'll start with the basics and go deeper from there. If a question is unclear, just ask me to put it another way, and it's fine to say you don't know.",
    resume
      ? "I've read your resume, but I'd like to hear it from you. Could you tell me a little about yourself and the work you're most proud of?"
      : "To begin, could you tell me a little about yourself and the work you've been doing?",
  ].join(" ");
}
