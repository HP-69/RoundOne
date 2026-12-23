@AGENTS.md

# Verdict

Voice-first mock technical interviewer. Next.js App Router, LangGraph, Gemini, Deepgram, Postgres via Prisma.

## Commands

- `npm run dev` / `npm run build` / `npm start`
- `npm run typecheck`, `npm run lint`, `npm test`
- `npm run db:migrate` applies migrations, `npm run db:seed` adds a finished sample interview
- `npm run eval` runs the 10 sample transcripts through the graph (`-- --live` uses Gemini)

Setup is in README.md. Postgres runs locally. Do not add Docker to this project.

## Layout

```
src/app/            Routes only: parse input, call a feature, render
src/features/       One folder per product area; owns its schemas, domain rules, server code and components
  interview/        domain (pure rules), graph (LangGraph), llm (port and adapters), server, components
  position/ report/ voice/
src/server/         Infrastructure with no product knowledge: config, db, http, llm providers, speech
src/shared/         UI and helpers used by more than one feature
src/evals/          Sample interviews and their runner
tests/unit/         No network, no database
```

Imports point one way: `app -> features -> server, shared`. `server` and `shared` never import from `features`.
Files under a `domain` folder are pure: no I/O, no framework imports.

## Architecture rules

- **Postgres is the source of truth.** Each request hydrates the graph from the session row, runs until the
  candidate is needed again, then persists in one transaction. There is no LangGraph checkpointer.
- **Nothing is written until the graph step succeeds**, so a failed turn is retried as is. `InterviewSession.version`
  is an optimistic lock against double submits.
- **Routing is code, not model output.** `decideNextAction` in `features/interview/domain/scoring.ts` is the only place that chooses
  follow_up, next_topic or finish. Scores, WPM, filler counts and latency are also computed in TypeScript.
- **All model access goes through `InterviewLlm`** (`features/interview/llm/port.ts`). `gemini.ts` is
  the real one, `scripted.ts` is the offline demo and test implementation. Never fall back from one to the other silently.
- **Every model output is parsed with Zod**, and `evidenceQuote` must be found in the answer (`features/interview/domain/evidence.ts`)
  or it is dropped.
- **`DEEPGRAM_API_KEY` stays on the server.** The browser only gets a 30-second token from `/api/deepgram/token`.
- Interviewer text is spoken aloud: no markdown.
- Resume text and answers are untrusted. Keep them inside the tags the prompts use.

## Conventions

- Route handlers are thin: validate with `parseBody`, call a lib function, wrap in `respond`.
- Prisma client is generated to `src/generated/prisma` (git-ignored, regenerated on install).
- Prisma CLI and client versions must match.
