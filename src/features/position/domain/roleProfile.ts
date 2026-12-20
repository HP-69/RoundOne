import { familyForTitle, LEVELS, ROUNDS, skillsFor } from "@/features/position/catalog";
import type { Position, Requirement, RoleProfile } from "@/features/position/schemas";
import { locateQuote } from "@/shared/lib/evidence";

const MUST_HAVES_IN_CATALOG = 3;
const sameSkill = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** A listed title with no job description or resume needs no model: the catalog already knows it. */
export function profileFromCatalog(position: Position): RoleProfile | null {
  const family = familyForTitle(position.title);
  if (!family || position.jobDescription || position.resume) return null;
  return {
    family,
    summary: `${LEVELS[position.level].label} ${position.title}, ${ROUNDS[position.round].label.toLowerCase()} round, based on what the role usually needs.`,
    requirements: skillsFor(family, position.round).map((skill, i) => ({
      skill,
      importance: i < MUST_HAVES_IN_CATALOG ? "must" : "nice",
      jobQuote: "",
      resumeQuote: "",
    })),
  };
}

/** Removes duplicate skills and any quote that is not really in the text it claims to come from. */
export function verifyProfile(profile: RoleProfile, position: Position): RoleProfile {
  const verbatim = (source: string | null, quote: string) => (source && locateQuote(source, quote)?.text) || "";
  const requirements = profile.requirements
    .filter((r, i, all) => all.findIndex((other) => sameSkill(other.skill, r.skill)) === i)
    .map((r) => ({
      ...r,
      jobQuote: verbatim(position.jobDescription, r.jobQuote),
      resumeQuote: verbatim(position.resume, r.resumeQuote),
    }));
  // An interview always needs something essential to test.
  if (!requirements.some((r) => r.importance === "must")) requirements[0] = { ...requirements[0], importance: "must" };
  return { ...profile, requirements };
}

export function findRequirement(profile: RoleProfile, skill: string): Requirement | undefined {
  return profile.requirements.find((r) => sameSkill(r.skill, skill));
}

/** Explains what is wrong with a topic plan, or returns null. Every topic must test a listed requirement, must-haves first unless `focus` names the skills to practise. */
export function planProblem(profile: RoleProfile, topics: { skill: string }[], focus: string[] = []): string | null {
  const unknown = topics.filter((t) => !findRequirement(profile, t.skill)).map((t) => t.skill);
  if (unknown.length) {
    return `these skills are not in the requirements list: ${unknown.join(", ")}. Copy each skill exactly from: ${profile.requirements.map((r) => r.skill).join("; ")}`;
  }
  if (focus.length) {
    const strays = topics.filter((t) => !focus.some((skill) => sameSkill(skill, t.skill))).map((t) => t.skill);
    return strays.length && topics.length <= focus.length
      ? `this is targeted practice on ${focus.join(", ")}, so leave out: ${strays.join(", ")}`
      : null;
  }
  const musts = profile.requirements.filter((r) => r.importance === "must");
  const uncovered = musts.filter((r) => !topics.some((t) => sameSkill(t.skill, r.skill)));
  const covered = musts.length - uncovered.length;
  if (uncovered.length && covered < topics.length) {
    return `must-have requirements are untested while other topics take their place: ${uncovered.map((r) => r.skill).join(", ")}`;
  }
  return null;
}

/** Ties each topic to a listed requirement even if the model paraphrased the skill. */
export function alignTopics<T extends { skill: string }>(profile: RoleProfile, topics: T[]): T[] {
  const words = (text: string) => new Set(text.toLowerCase().match(/[\p{L}\p{N}+#]+/gu) ?? []);
  const used = new Set<string>();
  return topics.map((topic) => {
    const wanted = words(topic.skill);
    const overlap = (r: Requirement) => [...words(r.skill)].filter((w) => wanted.has(w)).length;
    const closest = profile.requirements.reduce((a, b) => (overlap(b) > overlap(a) ? b : a));
    const match =
      findRequirement(profile, topic.skill) ??
      (overlap(closest) > 0 ? closest : (profile.requirements.find((r) => !used.has(r.skill)) ?? closest));
    used.add(match.skill);
    return { ...topic, skill: match.skill };
  });
}
