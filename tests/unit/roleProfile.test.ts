import { describe, expect, it } from "vitest";
import { alignTopics, planProblem, profileFromCatalog, verifyProfile } from "@/features/position/domain/roleProfile";
import { positionInputSchema, type Requirement, type RoleProfile } from "@/features/position/schemas";

const position = (extra: object = {}) =>
  positionInputSchema.parse({ title: "Backend Engineer", level: "mid", round: "technical", ...extra });
const requirement = (
  skill: string,
  importance: "must" | "nice" = "must",
  extra: Partial<Requirement> = {},
): Requirement => ({
  skill,
  importance,
  jobQuote: "",
  resumeQuote: "",
  ...extra,
});
const profile = (...requirements: Requirement[]): RoleProfile => ({ family: "backend", summary: "s", requirements });

describe("catalog profile", () => {
  it("covers a known title without a model", () => {
    expect(profileFromCatalog(position({ title: " backend engineer " }))?.requirements[0]).toMatchObject({
      skill: "API design",
      importance: "must",
    });
  });
  it("uses the round's own skills outside the technical round", () => {
    expect(profileFromCatalog(position({ round: "behavioral" }))?.requirements[0].skill).toBe("Ownership");
  });
  it.each([{ title: "Compiler Engineer" }, { jobDescription: "Rust" }, { resume: "Go" }])(
    "leaves %o to the model",
    (extra) => expect(profileFromCatalog(position(extra))).toBeNull(),
  );
});

describe("profile verification", () => {
  it("keeps real quotes, drops invented ones, and merges duplicates", () => {
    const verified = verifyProfile(
      profile(
        requirement("Kafka", "must", { jobQuote: "experience with KAFKA", resumeQuote: "Ran Kafka at Google" }),
        requirement("kafka", "nice"),
        requirement("Go"),
      ),
      position({ jobDescription: "5 years' experience with Kafka.", resume: "Built billing in Go." }),
    );
    expect(verified.requirements).toEqual([
      requirement("Kafka", "must", { jobQuote: "experience with Kafka" }),
      requirement("Go"),
    ]);
  });
  it("always leaves at least one must-have", () => {
    expect(verifyProfile(profile(requirement("Go", "nice")), position()).requirements[0].importance).toBe("must");
  });
});

describe("topic plan", () => {
  const p = profile(requirement("Go"), requirement("Kafka"), requirement("GraphQL", "nice"));
  const plan = (...skills: string[]) => skills.map((skill) => ({ skill }));

  it("accepts must-haves first, then nice-to-haves", () => {
    expect(planProblem(p, plan("Go", "Kafka", "GraphQL"))).toBeNull();
    expect(planProblem(p, plan("kafka"))).toBeNull();
  });
  it("rejects skills the job does not ask for", () =>
    expect(planProblem(p, plan("Go", "PHP", "Kafka"))).toMatch(/PHP/));
  it("rejects a nice-to-have that displaces a must-have", () =>
    expect(planProblem(p, plan("Go", "GraphQL"))).toMatch(/untested.*Kafka/));

  it("holds targeted practice to its skills while there are enough of them", () => {
    expect(planProblem(p, plan("GraphQL"), ["GraphQL"])).toBeNull();
    expect(planProblem(p, plan("Go", "GraphQL"), ["GraphQL", "Kafka"])).toMatch(/leave out: Go/);
    expect(planProblem(p, plan("GraphQL", "Go", "Kafka"), ["GraphQL"])).toBeNull();
  });

  it("maps paraphrased skills back to requirements", () => {
    expect(alignTopics(p, plan("Kafka streams", "GO", "Leadership")).map((t) => t.skill)).toEqual([
      "Kafka",
      "Go",
      "GraphQL",
    ]);
  });
});
