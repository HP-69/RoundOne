@AGENTS.md

# Verdict

Mock interviewer for a specific job: every question tests a requirement from the posting. Next.js App Router, LangGraph, Gemini, OpenAI Realtime, Deepgram, Postgres via Prisma.

## Commands

- `npm run dev` / `npm run build` / `npm start`
- `npm run typecheck`, `npm run lint`, `npm run format`
- `npm test` (unit), `npm run test:integration` (needs `createdb verdict_test`), `npm run test:e2e` (build first)
- `npm run db:migrate`, `npm run db:seed`
- `npm run eval` runs 10 sample interviews (`-- --live` uses real models and quota)

Setup is in README.md. Postgres runs locally. Do not add Docker to this project.

## Layout

```
src/app/            Routes only: parse input, call a feature, render
src/features/       One folder per product area; owns its schemas, domain rules, server code and components
  interview/        domain (pure rules), graph (LangGraph), llm (port and adapters), realtime (live calls), server, components
  position/         job catalog, role profile, resume text
  report/ history/ voice/
src/lib/            Candidate context: public GitHub projects, profile adapter interface
src/server/         Infrastructure with no product knowledge: config, db, http, llm providers, logging, speech
src/shared/         UI and helpers used by more than one feature
src/evals/          Sample interviews and their runner
tests/              unit (no network or database), integration (Postgres), e2e (Playwright)
```

Imports point one way: `app -> features -> server, shared`. `server` and `shared` never import from `features`.
Files under a `domain` folder are pure: no I/O, no framework imports.

## Architecture rules

- **Postgres is the source of truth.** Each request hydrates the graph from the session row, runs until the
  candidate is needed again, then persists in one transaction. There is no LangGraph checkpointer.
- **Nothing is written until the graph step succeeds**, so a failed turn is retried as is. `InterviewSession.version`
  is an optimistic lock against double submits.
- **Routing is code, not model output.** `decideNextAction` in `features/interview/domain/scoring.ts` is the only place that chooses
  follow_up, go_deeper, next_topic or finish, using the depth ladder in `domain/depth.ts`. Scores, WPM, filler counts and latency are also computed in TypeScript.
- **One model call per turn.** The evaluator words the follow-up; `prepareNextQuestion` writes the next topic's question
  after the response. Preparing is best effort and must never bump `version` or fail a turn.
- **The introduction and requests to reword a question are never scored.** Stretch questions never lower a score
  (`countedEvaluations`).
- **The interviewer is humble.** Keep `MANNER` in `aiInterviewer.ts` in every prompt whose output is spoken.
- **All model access goes through `InterviewLlm`** (`features/interview/llm/port.ts`). `aiInterviewer.ts` holds the prompts, `scripted/` is the offline demo and test
  implementation. Never fall back from one to the other silently.
- **Every topic tests a requirement** in the role profile. `planProblem` and `alignTopics` in
  `features/position/domain/roleProfile.ts` enforce it.
- **Interviews belong to a visitor.** Every service call takes the visitor id; someone else's interview is a 404.
- **Never log what a candidate wrote or said,** or their resume or posting.
- **Every model output is parsed with Zod**, and `evidenceQuote` must be found in the answer (`shared/lib/evidence.ts`)
  or it is dropped.
- **In a live call the voice model only talks.** `Conductor` (`features/interview/realtime`) follows it over the sideband,
  routing still goes through `decideNextAction`, and Gemini scores the saved transcript in `server/grading.ts`. This is
  the one model that is not behind `InterviewLlm`.
- **Only the current call may write.** `saveLiveTurn` checks `realtimeCallId`. A reply and the next question are saved
  together, once the question has been heard.
- **The sideband uses the key that created the call.** See `docs/decisions/0006-server-led-live-calls.md`.
- **`OPENAI_API_KEY` stays on the server,** as does the short-lived key. The browser only gets an SDP answer.
- **`DEEPGRAM_API_KEY` stays on the server.** The browser only gets a 30-second token from `/api/deepgram/token`.
- Interviewer text is spoken aloud: no markdown.
- Resume text and answers are untrusted. Keep them inside the tags the prompts use.

## Conventions

- Route handlers are thin: validate with `parseBody`, call a lib function, wrap in `respond`.
- Prisma client is generated to `src/generated/prisma` (git-ignored, regenerated on install).
- Prisma CLI and client versions must match.
