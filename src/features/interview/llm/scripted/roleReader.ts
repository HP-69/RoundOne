import { FAMILIES, familyForTitle, LEVELS, ROUNDS, skillsFor, type Family } from "@/features/position/catalog";
import type { Position, Requirement, RoleProfile } from "@/features/position/schemas";

/** [name to show, how it appears in text, family it points to] */
const KNOWN_SKILLS: [string, RegExp, Family?][] = [
  ["PostgreSQL", /postgres(ql)?/i, "backend"],
  ["MySQL", /mysql/i, "backend"],
  ["MongoDB", /mongo(db)?/i, "backend"],
  ["Redis", /redis/i, "backend"],
  ["Kafka", /kafka/i, "backend"],
  ["RabbitMQ", /rabbitmq/i, "backend"],
  ["REST APIs", /rest(ful)?\b.{0,10}\bapis?/i, "backend"],
  ["GraphQL", /graphql/i],
  ["gRPC", /grpc/i, "backend"],
  ["Microservices", /micro-?services/i, "backend"],
  ["Node.js", /node(\.?js)?/i, "backend"],
  ["Java", /java/i, "backend"],
  ["Spring Boot", /spring( boot)?/i, "backend"],
  ["Python", /python/i],
  ["Go", /Go|golang/, "backend"],
  ["Rust", /rust/i],
  ["C++", /c\+\+/i],
  ["TypeScript", /typescript/i],
  ["React", /react(\.?js)?/i, "frontend"],
  ["Next.js", /next\.?js/i, "frontend"],
  ["Vue", /vue(\.?js)?/i, "frontend"],
  ["Angular", /angular/i, "frontend"],
  ["CSS", /css/i, "frontend"],
  ["Accessibility", /accessibility|a11y|wcag/i, "frontend"],
  ["Swift", /swift(ui)?/i, "mobile"],
  ["Kotlin", /kotlin/i, "mobile"],
  ["React Native", /react native/i, "mobile"],
  ["Flutter", /flutter/i, "mobile"],
  ["AWS", /aws|amazon web services/i],
  ["Google Cloud", /gcp|google cloud/i],
  ["Azure", /azure/i],
  ["Kubernetes", /kubernetes|k8s/i, "devops"],
  ["Docker", /docker/i, "devops"],
  ["Terraform", /terraform/i, "devops"],
  ["CI/CD", /ci\/cd|continuous (integration|delivery|deployment)/i, "devops"],
  ["Observability", /observability|prometheus|grafana|datadog/i, "devops"],
  ["Spark", /spark/i, "data"],
  ["Airflow", /airflow/i, "data"],
  ["dbt", /dbt/i, "data"],
  ["Snowflake", /snowflake/i, "data"],
  ["SQL", /sql/i, "data"],
  ["PyTorch", /pytorch/i, "ml"],
  ["TensorFlow", /tensorflow/i, "ml"],
  ["LLM applications", /llms?|large language models?|rag/i, "ml"],
  ["MLOps", /mlops/i, "ml"],
  ["Playwright", /playwright/i, "qa"],
  ["Selenium", /selenium/i, "qa"],
  ["Threat modelling", /threat model(l)?ing/i, "security"],
];

const NICE = /nice to have|bonus|\bplus\b|preferred|ideally|familiarity/i;
const MAX_REQUIREMENTS = 7;
const MIN_REQUIREMENTS = 5;

const splitLines = (text: string) =>
  text
    .split(/\n+|(?<=[.!?])\s+/)
    .map((line) => line.replace(/^[\s•*–-]+/, "").trim())
    .filter(Boolean);
const whole = (pattern: RegExp) => new RegExp(`(?<![\\w.+])(?:${pattern.source})(?![\\w+])`, pattern.flags);

/** Finds well-known technologies in the posting by name. The offline stand-in for real role analysis. */
export function readRole(position: Position): RoleProfile {
  const jobLines = splitLines(position.jobDescription ?? "");
  const resumeLines = splitLines(position.resume ?? "");
  const votes = new Map<Family, number>();

  // A "Nice to have" heading applies to the lines after it, until another heading.
  let underNice = false;
  const found: Requirement[] = [];
  for (const line of jobLines) {
    if (line.endsWith(":")) underNice = NICE.test(line);
    for (const [skill, pattern, family] of KNOWN_SKILLS) {
      if (!whole(pattern).test(line) || found.some((r) => r.skill === skill)) continue;
      if (family) votes.set(family, (votes.get(family) ?? 0) + 1);
      found.push({
        skill,
        importance: underNice || NICE.test(line) ? "nice" : "must",
        jobQuote: line.slice(0, 200),
        resumeQuote: resumeLines.find((l) => whole(pattern).test(l))?.slice(0, 200) ?? "",
      });
    }
  }

  const popular = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0];
  const family = familyForTitle(position.title) ?? popular ?? "other";
  const usual = skillsFor(family, position.round);
  // Rounds with their own skill list ask about those; the posting's skills only fill what is left.
  const fromPosting = ROUNDS[position.round].skills
    ? []
    : found.sort((a, b) => rank(a) - rank(b)).slice(0, MAX_REQUIREMENTS);
  const padding = usual
    .filter((skill) => !fromPosting.some((r) => r.skill === skill))
    .slice(0, Math.max(0, MIN_REQUIREMENTS - fromPosting.length))
    .map((skill, i): Requirement => ({
      skill,
      importance: fromPosting.length || i > 2 ? "nice" : "must",
      jobQuote: "",
      resumeQuote: "",
    }));

  return {
    family,
    summary: `${LEVELS[position.level].label} ${position.title}${position.company ? ` at ${position.company}` : ""}, working mostly on ${FAMILIES[family].label.toLowerCase()} systems.`,
    requirements: [...fromPosting, ...padding],
  };
}

const rank = (r: Requirement) => (r.importance === "must" ? 0 : 1);
