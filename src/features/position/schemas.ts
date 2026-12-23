import { z } from "zod";
import { FAMILIES, LEVELS, ROUNDS, type Family, type Level, type Round } from "./catalog";

const keysOf = <K extends string>(record: Record<K, unknown>) => Object.keys(record) as [K, ...K[]];
export const familySchema = z.enum(keysOf<Family>(FAMILIES));
export const levelSchema = z.enum(keysOf<Level>(LEVELS));
export const roundSchema = z.enum(keysOf<Round>(ROUNDS));

export const MAX_CONTEXT_CHARS = 15_000;
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => value || null);

/** What the candidate tells us about the job. */
export const positionInputSchema = z.object({
  title: z.string().trim().min(2, "Enter the job title").max(100),
  company: optionalText(100),
  level: levelSchema,
  round: roundSchema,
  jobDescription: optionalText(MAX_CONTEXT_CHARS),
  resume: optionalText(MAX_CONTEXT_CHARS),
});
export type Position = z.output<typeof positionInputSchema>;

export const requirementSchema = z.object({
  skill: z.string().trim().min(1).max(60).describe("One skill or responsibility, 1 to 5 words"),
  importance: z.enum(["must", "nice"]).describe("must if the posting requires it or the job can't be done without it"),
  jobQuote: z.string().max(300).describe("Exact words from the job description that show this, or an empty string"),
  resumeQuote: z
    .string()
    .max(300)
    .describe("Exact words from the resume that best support this skill, or an empty string"),
});
export type Requirement = z.infer<typeof requirementSchema>;

export const roleProfileSchema = z.object({
  family: familySchema,
  summary: z.string().trim().min(1).max(400).describe("One or two sentences on what this person will be hired to do"),
  requirements: z.array(requirementSchema).min(3).max(8).describe("Most important first, no overlaps"),
});
export type RoleProfile = z.infer<typeof roleProfileSchema>;
