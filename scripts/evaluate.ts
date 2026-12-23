import "dotenv/config";
import { runSample, type SampleResult } from "@/evals/runSample";
import { SAMPLES } from "@/evals/samples";
import { getInterviewer } from "@/features/interview/llm";
import { createScriptedLlm } from "@/features/interview/llm/scripted";

const live = process.argv.includes("--live");
if (live) process.env.LLM_PROVIDERS = "gemini,groq";

async function main() {
  const llm = live ? getInterviewer() : createScriptedLlm();
  console.log(`Running ${SAMPLES.length} sample interviews with ${llm.name}\n`);

  const settled = await Promise.allSettled(SAMPLES.map((sample) => runSample(sample, llm)));
  const results: SampleResult[] = [];
  let failures = 0;
  settled.forEach((outcome, i) => {
    if (outcome.status === "rejected") {
      failures++;
      console.log(`FAIL  ${SAMPLES[i].name}: ${outcome.reason}`);
      return;
    }
    const { sample, state, path, problems } = outcome.value;
    if (!live && path !== sample.scriptedPath) problems.push(`path ${path}, expected ${sample.scriptedPath}`);
    if (problems.length) failures++;
    results.push(outcome.value);
    console.log(
      `${problems.length ? "FAIL" : "ok  "}  ${sample.name.padEnd(32)} ${path.padEnd(16)} ${state.report?.overallScore ?? "-"}  ${state.report?.verdictBand ?? "-"}`,
    );
    problems.forEach((p) => console.log(`        ${p}`));
  });

  const scores = (quality: string) =>
    results.filter((r) => r.sample.quality === quality).map((r) => r.state.report?.overallScore ?? 0);
  if (Math.min(...scores("strong")) <= Math.max(...scores("weak"))) {
    failures++;
    console.log("FAIL  a weak sample scored at least as high as a strong one");
  }
  console.log(failures ? `\n${failures} failed` : "\nAll passed");
  process.exitCode = failures ? 1 : 0;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
