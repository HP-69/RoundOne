import { depthLadder } from "@/features/interview/domain/depth";
import { competenciesFor } from "@/features/interview/domain/scoring";
import type { SessionView } from "@/features/interview/schemas";
import { roleName, roundName } from "@/features/position/format";
import { assessRoleFit } from "./roleFit";
import { projectCoverage } from "./projects";
import { pairTurns } from "./turns";

const bullets = (items: string[]) => items.map((item) => `- ${item}`).join("\n");
const quote = (text: string) =>
  text
    .split("\n")
    .map((line) => `> ${line}`)
    .join("\n");
const cell = (text: string) => text.replaceAll("|", "\\|").replaceAll("\n", " ");

/** The report as a document to keep or paste into notes. Null while the interview is still running. */
export function reportToMarkdown(session: SessionView): string | null {
  const { report, position } = session;
  if (!report) return null;
  const fit = assessRoleFit(session.roleProfile, session.evaluations, position.level);
  const ladder = depthLadder(position.round);
  const discussed = projectCoverage(session).filter((p) => p.discussed);
  const speech = [
    report.avgWpm !== null && `${report.avgWpm} words per minute`,
    `${report.totalFillerWords} filler words`,
    report.avgResponseLatencyMs !== null && `${(report.avgResponseLatencyMs / 1000).toFixed(1)}s to start answering`,
  ].filter(Boolean);

  const sections = [
    `# ${roleName(position)}`,
    `${roundName(position)}, ${session.createdAt.slice(0, 10)}. Scored by ${session.evaluator}.`,
    `**${report.overallScore.toFixed(1)} / 5: ${report.verdictBand}**`,
    ...(report.summary ? [`## How deep your knowledge goes\n\n${report.summary}`] : []),
    `## Role fit\n\n| Requirement | Importance | Result | Depth reached | Score |\n| --- | --- | --- | --- | --- |\n${fit.requirements
      .map(
        (r) =>
          `| ${cell(r.skill)} | ${r.importance === "must" ? "Must have" : "Nice to have"} | ${r.status} | ${r.depth ? ladder[r.depth].label : ""} | ${r.score?.toFixed(1) ?? ""} |`,
      )
      .join("\n")}`,
    ...(session.repos.length
      ? [`## GitHub projects discussed\n\n${discussed.length ? bullets(discussed.map((p) => p.name)) : "None."}`]
      : []),
    `## What worked\n\n${bullets(report.strengths)}`,
    `## What held you back\n\n${bullets(report.weakAreas)}`,
    `## What to do next\n\n${bullets(report.nextSteps)}`,
    `## Speech\n\n${speech.join(", ")}.`,
    "## Answers",
    ...pairTurns(session).map(({ question, answer, evaluation }, i) => {
      const scores = competenciesFor(position.round)
        .map((c) => `${c.label} ${evaluation[c.key]}`)
        .join(", ");
      return [
        `### ${i + 1}. ${question}`,
        quote(answer.content),
        `${ladder[evaluation.difficulty].label} question. ${scores}`,
        `**Coaching:** ${evaluation.feedback}`,
        `**A stronger answer:** ${evaluation.strongerAnswer}`,
      ].join("\n\n");
    }),
  ];
  return `${sections.join("\n\n")}\n`;
}
