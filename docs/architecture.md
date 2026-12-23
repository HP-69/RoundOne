# Architecture

This document is the deep technical reference for **Verdict**. For product setup and a full walkthrough, see [`README.md`](../README.md). Editable **Eraser.io** diagrams matching every view below live in [`architecture.eraser`](./architecture.eraser) and [`docs/eraser/`](./eraser/README.md).

| Editable Eraser Diagram                                                  | Purpose                                                                                                                                  |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------- |
| [`architecture.eraser`](./architecture.eraser)                           | Full system topology (Browser, Proxy, Next.js API, Features, LangGraph, LLM Failover, OpenAI Realtime, Deepgram WSS, GitHub, PostgreSQL) |
| [`eraser/interview-workflow.eraser`](./eraser/interview-workflow.eraser) | Dynamic LangGraph state machine, depth ladder, clarification branch, optimistic commit, and `after()` prefetch                           |
| [`eraser/voice-sequence.eraser`](./eraser/voice-sequence.eraser)         | Real-time voice streaming via 30-second Deepgram tokens and speech telemetry                                                             |
| [`eraser/database-erd.eraser`](./eraser/database-erd.eraser)             | Complete Prisma 7 PostgreSQL Entity Relationship Diagram                                                                                 |

---

## 1. System Topology

```mermaid
flowchart TB
  subgraph Client["Browser Client"]
    UI["App Router Pages<br/>/ · /interview/[id] · /report/[id] · /history"]
    Worklet["AudioWorklet<br/>public/pcm-worklet.js<br/>(100 ms Int16 PCM)"]
    Transcriber["LiveTranscriber<br/>(backlog queue + Deepgram SDK)"]
    TTS["BrowserSpeechOutput<br/>(sentence-chunked Web Speech API)"]
    Call["RealtimeCall<br/>(WebRTC audio + AudioContext meters)"]
  end

  subgraph Edge["Request Proxy (src/proxy.ts)"]
    Proxy["Visitor Cookie (httpOnly) +<br/>x-verdict-visitor Header +<br/>Per-request CSP Nonce"]
  end

  subgraph Server["Next.js 16.5 App Server (stateless, except for live calls)"]
    API["Thin Route Handlers<br/>src/app/api/*<br/>(parseBody · enforceRateLimit · respond)"]
    Services["Feature Services & Domain<br/>src/features/*<br/>(interview · position · report · history · voice)"]
    Live["Live calls<br/>liveCalls.ts · Conductor<br/>(one per call, held in this process)"]
    Graph["LangGraph StateGraph<br/>(no checkpointer)"]
    Port["InterviewLlm Port<br/>aiInterviewer.ts | scripted/"]
    Infra["Infrastructure<br/>src/server/*, src/lib/*<br/>(db · llm · speech · realtime · http · observability · config · GitHub)"]
  end

  subgraph Data["Shared Persistence"]
    PG[("PostgreSQL<br/>(Prisma 7 + @prisma/adapter-pg)")]
  end

  subgraph External["External APIs"]
    Gemini["Google Gemini API<br/>(gemini-3.5-flash-lite)"]
    Groq["Groq Chat Completions<br/>(openai/gpt-oss-120b)"]
    DG["Deepgram API & WSS<br/>(nova-3 streaming STT)"]
    OAI["OpenAI Realtime<br/>gpt-realtime-2.1-mini"]
    GH["GitHub REST API<br/>public repositories and READMEs"]
  end

  UI -->|HTTPS| Proxy --> API
  API --> Services --> Graph --> Port --> Infra
  API --> Live --> Services
  API -.->|"after() non-blocking"| Services
  Infra --> PG
  Infra -->|Primary| Gemini
  Infra -.->|Failover| Groq
  Infra -->|"30s token grant"| DG
  Worklet --> Transcriber
  Transcriber -->|"POST /api/deepgram/token"| API
  Transcriber <-->|"Direct WSS (audio never hits app)"| DG
  UI --> TTS
  UI --> Call
  Call -->|"POST /api/realtime/session (SDP offer)"| API
  Call <-->|"WebRTC audio"| OAI
  Live -->|"client_secrets · calls · hangup"| OAI
  Live <-->|"Sideband WSS ?call_id=…"| OAI
  Live -->|"Each turn, as it is heard"| PG
  Infra -->|"Candidate's projects"| GH
```

---

## 2. Layered Architecture & Dependency Rules

Imports strictly flow one direction: **`src/app` → `src/features` → `src/server`, `src/shared`**. Files inside any `domain/` folder are pure TypeScript with zero I/O or framework imports.

| Layer                 | Directory        | Responsibility                                                                                                                                                                                                                                             | Hard Boundary                                          |
| --------------------- | ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------ |
| **Routes & Pages**    | `src/app/`       | Parse input, enforce rate limits, invoke a feature service, wrap errors with `respond()`, render RSC/client views                                                                                                                                          | Must not contain business rules                        |
| **Product Features**  | `src/features/*` | One folder per product area (`interview`, `position`, `report`, `history`, `voice`) owning its schemas, pure domain rules, graph, prompts, server code, and UI                                                                                             | Must never be imported by `src/server` or `src/shared` |
| **Infrastructure**    | `src/server/`    | Config validation (`env.ts`), Prisma client (`db/`), HTTP helpers/rate limits/CSP/cookies (`http/`), LLM providers & failover (`llm/`), structured logging (`observability/`), Deepgram token minting (`speech/`), OpenAI calls and sideband (`realtime/`) | Knows nothing about interviews, rubrics, or prompts    |
| **Shared Primitives** | `src/shared/`    | Cross-feature UI components (`Brand`, `ChoiceCards`, `Notice`, `fields`) and helpers (`locateQuote`, `requestJson`)                                                                                                                                        | Must never import from `src/features`                  |
| **Evaluations**       | `src/evals/`     | Ten deterministic sample interviews and an independent routing invariant checker                                                                                                                                                                           | Used by `npm run eval` and unit tests                  |

`src/features/interview/llm/port.ts` (`InterviewLlm`) is the hard boundary between the interview engine and any language model. Prompts, `MANNER`, and untrusted-input tags live strictly on the feature side (`aiInterviewer.ts`); transport, JSON schema conversion, retries, and cooldowns live strictly on the infrastructure side (`src/server/llm/`).

---

## 3. End-to-End Interview State Machine (LangGraph)

```mermaid
flowchart LR
  START((START)) --> Entry{routeEntry}
  Entry -->|"topics.length === 0"| Role[roleAnalyst]
  Entry -->|"!introduced"| IntroListen[introductionListener]
  Entry -->|"introduced"| Eval[rubricEvaluator]
  Entry -->|"endRequested"| Report[reportGenerator]

  Role -->|"verified RoleProfile"| Loader[contextLoader]
  Loader -->|"aligned Topics"| Ask[interviewerNode]
  IntroListen -->|"introduced = true"| Ask

  Eval -->|"clarification (< 2)"| Ask
  Eval -->|"follow_up / go_deeper / next_topic"| Ask
  Eval -->|"finish"| Report

  Ask -->|"pendingAnswers > 0<br/>(batch / tests)"| NextLoop{introduced?}
  NextLoop -->|no| IntroListen
  NextLoop -->|yes| Eval
  Ask -->|"await candidate"| END1((END))
  Report --> END2((END))
```

1. **`roleAnalyst`**:
   - If the job title is in `POSITIONS` (`src/features/position/catalog.ts`) **and** neither a job description nor a resume was provided, it builds the `RoleProfile` from the built-in catalog at **zero model cost**.
   - Otherwise, it calls `llm.analyseRole(position)` to extract 4–8 concrete requirements (`must` or `nice`), with verbatim `jobQuote` and `resumeQuote` citations.
   - `verifyProfile()` deduplicates skills, strips any quote not matched verbatim by `locateQuote()`, and guarantees at least one `must` requirement exists.
2. **`contextLoader`**:
   - Calls `llm.planTopics({ position, profile, practice, topicCount })` for 3, 5, or 7 topics ordered approachable → demanding.
   - `planProblem()` checks that every topic maps to a requirement and covers all `must` requirements before any `nice` (unless targeted `practice.skills` overrides it). If rejected, the generator sends the complaint back for one corrective retry.
   - `alignTopics()` repairs any remaining paraphrased skill names in code using word-overlap matching.
3. **`interviewerNode` (intro)**:
   - On session creation (`introduced: false`), emits a deterministic warm introduction via `introductionFor(position)` — **zero LLM call, zero latency**.
   - For targeted retries (`POST /api/interview/[id]/practice`), `introduced` starts as `true` so the candidate skips straight to the first weak skill.
4. **`introductionListener`**:
   - Records the candidate's opening self-introduction and sets `introduced: true`. Never scored; shapes subsequent questions through transcript context.
5. **`rubricEvaluator`**:
   - If `answer.skipped`, creates a deterministic `rule: skipped` evaluation (all scores `1`) with **zero LLM call**.
   - Otherwise, pre-computes all three possible routing outcomes (`followUps: { missing: stepAfter(1), thin: stepAfter(2), good: stepAfter(PASSING) }`) and calls `llm.evaluate()` **once**. The model chooses `kind` (`answer` | `clarification`), scores the four dimensions (`1–5`), cites a verbatim `evidenceQuote`, writes `feedback` and `strongerAnswer`, and drafts `acknowledgement` and `followUp`.
   - If `kind === "clarification"` and `clarifications < 2`, no score is recorded, `clarifications` increments, and `interviewerNode` asks the reworded question.
   - Otherwise, `decideNextAction()` chooses `follow_up`, `go_deeper`, `next_topic`, or `finish`, and `locateQuote()` drops any non-verbatim `evidenceQuote`.
6. **`interviewerNode` (question)**:
   - Uses `next.question` (already written by `rubricEvaluator` for `clarify`, `follow_up`, or `go_deeper`), OR `state.prepared` (if `topicIndex` matches for `next_topic`), OR falls back to `llm.askQuestion()`.
   - Prepends `acknowledgement` if combined length stays within `MAX_QUESTION_CHARS` (`700`), and runs `toSpeakable()` to strip any stray markdown before TTS reads it aloud.
7. **`reportGenerator`**:
   - Filters `evaluations` through `countedEvaluations(evaluations, level)` so stretch questions beyond expected depth can raise a score but never lower it.
   - Computes `overallScore` and aggregates speech metrics (`avgWpm`, `totalFillerWords`, `avgResponseLatencyMs`) in TypeScript.
   - Calls `llm.synthesizeReport()` for the narrative summary, strengths, weak areas, next steps, and proposed verdict band.
   - Clamps the proposed verdict via `reconcileBand()` so the model can shift at most **one band** from the numeric score's anchor.

> **Graph safety ceiling:** `RECURSION_LIMIT = MAX_TOPICS * (MAX_FOLLOW_UPS + 1) * (MAX_CLARIFICATIONS + 1) * 2 + 7` (`7 * 3 * 3 * 2 + 7 = 133`).

---

## 4. Finding Knowledge Depth (The 3-Rung Ladder)

Every topic is climbed across three rungs defined in `src/features/interview/domain/depth.ts`:

| Rung  | Technical / System Design                   | Algorithms                                 | Behavioural                                    |
| ----- | ------------------------------------------- | ------------------------------------------ | ---------------------------------------------- |
| **1** | Foundations — core idea in plain words      | Foundations — idea behind the technique    | Example — one real situation, told simply      |
| **2** | Applied — realistic situation from this job | Applied — concrete problem + complexity    | Own role — what they personally did and why    |
| **3** | Advanced — internals, failure modes, scale  | Advanced — hard edge cases, tighter bounds | Reflection — result, lessons, link to this job |

**Starting rung (`startingDifficulty`)**: Topic 0 always starts at **1 (Foundations)**. Later topics start at **1** for `junior`, and **2 (Applied)** for `mid`, `senior`, and `staff`.

**Routing rules (`nextStep`)**: With `solidity = min(depthScore, accuracyScore)`, `PASSING = 3`, and `MAX_FOLLOW_UPS = 2` (up to 3 scored answers per topic):

| Condition                                                                           | Action                                | Next Difficulty          |
| ----------------------------------------------------------------------------------- | ------------------------------------- | ------------------------ |
| `skipped === true`                                                                  | Leave topic (`next_topic` / `finish`) | Next topic starting rung |
| `asked.length > 2`                                                                  | Leave topic                           | Next topic starting rung |
| `solidity >= 3` and rung above is unasked                                           | `go_deeper`                           | `difficulty + 1`         |
| `solidity >= 3` and top reached or rung above already asked                         | Leave topic                           | Next topic starting rung |
| `solidity === 1` and rung below is unasked                                          | `follow_up`                           | `difficulty - 1`         |
| `solidity === 2` (or `1` with no unasked rung below) and first attempt at this rung | `follow_up`                           | Same `difficulty`        |
| Second miss at this rung and rung below is unasked                                  | `follow_up`                           | `difficulty - 1`         |
| Second miss and no unasked rung below                                               | Leave topic                           | Next topic starting rung |

**Expected depth & stretch protection (`expectedDepth`, `countedEvaluations`)**:

- `junior` → 1 (Foundations), `mid` → 2 (Applied), `senior` / `staff` → 3 (Advanced).
- A question whose `difficulty > expectedDepth(level)` is a **stretch**. It is excluded from `overallScore` and requirement scoring whenever its single-turn average is lower than the candidate's non-stretch answers for that same skill.

---

## 5. Single-Call Turn Performance & Speculative Prefetching

```mermaid
sequenceDiagram
  autonumber
  participant C as Browser
  participant R as POST /api/interview/turn
  participant S as interview/server/service.ts
  participant L as LLM (12s interactive timeout)
  participant DB as PostgreSQL

  C->>R: Submit answer (with questionId)
  R->>S: takeTurn()
  S->>DB: Load session (messages, evaluations)
  S->>L: 1 call: llm.evaluate(answer, followUps={missing, thin, good})
  L-->>S: kind + rubric + ack + followUp
  Note over S: decideNextAction() in TS<br/>next_topic? Uses preparedQuestion if ready
  S->>DB: $transaction UPDATE WHERE version = old (version + 1)
  DB-->>S: Commit OK
  S-->>R: SessionView
  R-->>C: 200 OK (SessionView)
  Note over R,DB: Next.js after() — non-blocking
  R->>S: prepareNextQuestion(id, visitor)
  S->>L: llm.askQuestion(mode="prepare_topic", topicIndex + 1)
  L-->>S: Pre-written transition + question
  S->>DB: UPDATE WHERE id & topicIndex & IN_PROGRESS (no version bump)
```

- **Regular turns**: exactly **1** LLM call (unless `next_topic` arrives before `prepareNextQuestion` finishes or `prepareNextQuestion` failed, in which case `interviewerNode` generates it in-turn).
- **Opening introduction**: **0** LLM calls.
- **Skip**: **0** LLM calls for scoring (1 call only if moving to `next_topic` without a prepared question).
- **Final turn**: **2** LLM calls (`evaluate` + `synthesizeReport`).
- `prepareNextQuestion` **never increments `version`** and checks `WHERE topicIndex = row.topicIndex AND status = 'IN_PROGRESS'`, so it can never conflict with or fail a candidate's submit. See [Decision 0005](decisions/0005-one-model-call-per-turn.md).

---

## 6. State, Concurrency & Failure Semantics

- **Postgres is the sole source of truth** (no LangGraph checkpointer). Any instance can handle any request, except that a live call stays with the process that placed it. See [Decision 0001](decisions/0001-postgres-over-graph-checkpoints.md).
- **Optimistic locking**: `InterviewSession.version` is incremented atomically inside `db().$transaction(...)` using `updateMany({ where: { id, version: row.version, status: "IN_PROGRESS" } })`. Simultaneous double-submits return `409 Conflict` for the slower request.
- **Stale tab protection**: `answer` and `skip` requests must match `request.questionId === lastMessage.id`.
- **Write-after-success**: Nothing is written to Postgres until the entire graph invocation finishes cleanly. If an LLM times out or fails, the session is untouched and the candidate can retry the exact same answer.
- **No silent demo fallback**: If all configured LLM providers fail, `respond()` returns `502`/`503` with an actionable error. The scripted evaluator only runs when explicitly enabled via `LLM_PROVIDERS="scripted"`. See [Decision 0004](decisions/0004-no-silent-demo-fallback.md).

---

## 7. Multi-Provider LLM Failover & Structured Output

```mermaid
flowchart TD
  Req["StructuredTask<T><br/>(schema, system, prompt, temp, timeoutMs, check?)"] --> Filter["Filter configuredModels()<br/>Skip models in 60s rate-limit cooldown<br/>(fall back to all if all cooling)"]
  Filter --> Loop["Next model in LLM_PROVIDERS order"]
  Loop --> Schema["toJsonSchema(zodSchema)<br/>Groq also runs withoutLimits()"]
  Schema --> Attempt["Attempt 1 (then at most 1 retry)"]
  Attempt --> Call["model.generate()"]
  Call -->|JSON + Zod OK| Check{"Optional check(value)<br/>e.g. verbatim quote / must-haves"}
  Check -->|null| OK["Return { value, model }"]
  Check -->|complaint| Retry{"Attempt < 2?"}
  Call -->|invalid JSON / schema fail| Retry
  Retry -->|yes| Attempt
  Retry -->|no| Usable{"Valid JSON existed?"}
  Usable -->|yes| OK
  Usable -->|no| Next["Log llm.model_failed<br/>Try next provider"]
  Call -->|429 rate_limited| Cool["Set 60s per-instance cooldown"] --> Next
  Call -->|4xx/5xx/timeout| Next
  Next --> More{"More models?"}
  More -->|yes| Loop
  More -->|no| Err["Throw ModelError (502 / 503)"]
```

- **Default order**: `gemini` (`gemini-3.5-flash-lite`) → `groq` (`openai/gpt-oss-120b` with `reasoning_effort: "low"` and strict JSON schema).
- **Interactive timeout**: `12_000 ms` on `evaluate` and `askQuestion`; `30_000 ms` default on `analyseRole`, `planTopics`, and `synthesizeReport`.
- **Groq compatibility**: `withoutLimits()` strips JSON Schema keywords unsupported by strict constrained decoding (`minLength`, `maxLength`, `minimum`, `maximum`, etc.) and appends them to field `description` so the model still knows the constraints while Zod enforces them strictly on parse.
- **Provenance**: Every `TurnEvaluation.evaluatedBy` stores the exact model ID that scored that answer, so mid-interview failover is completely transparent on the report.

---

## 8. Voice Streaming & Telemetry

```mermaid
sequenceDiagram
  participant B as Browser + AudioWorklet
  participant S as Next.js Server
  participant DG as Deepgram (nova-3)

  B->>S: POST /api/deepgram/token { sessionId }
  Note over S: Checks ownership, IN_PROGRESS,<br/>and 200/hr voice rate limit
  S->>DG: auth.v1.tokens.grant({ ttl_seconds: 30 })
  DG-->>S: short-lived accessToken
  S-->>B: { accessToken }
  Note over B: Mic chunks queued in backlog[]<br/>until socket opens (no lost first words)
  B->>DG: WSS wss://api.deepgram.com (linear16 PCM, 100 ms chunks)
  DG-->>B: interim / is_final / speech_final + word timestamps
  B->>DG: CloseStream (4s drain timeout)
  DG-->>B: final trailing words
  B->>S: POST /api/interview/turn (transcript, durationMs, responseLatencyMs)
```

- **Server key isolation**: `DEEPGRAM_API_KEY` never leaves the server. See [Decision 0003](decisions/0003-short-lived-speech-tokens.md).
- **Zero audio storage**: Audio flows directly from the browser `AudioWorklet` to Deepgram over WSS.
- **No reconnect restarts**: `reconnectAttempts: 0` because reconnecting would reset word timestamps to zero; drops are surfaced clearly to the user with everything captured so far.
- **Speech telemetry** (`src/features/interview/domain/telemetry.ts`):
  - `wordsPerMinute`: computed over spoken answers with `durationMs >= 1000`.
  - `countFillerWords`: detects `um`, `uh`, `uhm`, contextual `like`, and contextual `you know`, splitting on punctuated pauses so `, like` is counted even after meaningful preceding words.
  - `responseLatencyMs`: elapsed ms from end of AI speech (`questionEndedAt`) to the first transcribed word timestamp.
- **Text-to-speech**: `BrowserSpeechOutput` (`src/features/voice/speechOutput.ts`) reads interviewer replies sentence by sentence to avoid Chrome's ~15-second utterance cutoff, selecting natural/premium English voices when available.

---

### Live calls

The browser holds the audio over WebRTC and `Conductor` (`src/features/interview/realtime/conductor.ts`) runs the interview over a server-side WebSocket to the same call. See the [sequence diagram](../README.md#live-conversation-openai-realtime-over-webrtc) and [Decision 0006](decisions/0006-server-led-live-calls.md).

- **Routing**: the voice model reports how solid a reply was through a forced tool call; `advance()` (`domain/liveInterview.ts`) applies `decideNextAction`.
- **Saving**: a reply and the next question are saved together once the question has been heard. Only the call named in `realtimeCallId` may write.
- **Tampering**: instructions or conversation items that the server did not send end the call.
- **Limits**: each call ends after `topics × 6 + 5` minutes.
- **Scoring**: `finishInterview` (`server/grading.ts`) hangs up, scores the saved transcript, and writes every score and the report in one transaction, so a failure can simply be retried.
- **Falling back**: `continueWithout` scores what was said and carries on from the same question.

---

## 9. Security, Privacy & Observability

- **Anonymous session isolation (`src/proxy.ts`, `src/server/http/visitor.ts`)**: Random UUID stored in `verdict_visitor` (`httpOnly`, `sameSite: lax`, `secure` on HTTPS, 1-year `maxAge`). `x-verdict-visitor` is unconditionally overwritten on every request so clients cannot spoof identity. Every query scopes by `visitorId`; another visitor's ID returns `404` (never `403`, preventing ID enumeration). Public seeded samples have `visitorId = null`.
- **Content Security Policy**: Per-request cryptographic nonce generated in `src/proxy.ts`; `script-src 'self' 'nonce-...'`; `connect-src 'self' wss://api.deepgram.com`; `frame-ancestors 'none'`; `object-src 'none'`.
- **Static security headers** (`next.config.ts`): `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `Permissions-Policy: microphone=(self), camera=(), geolocation=()`, `Strict-Transport-Security: max-age=31536000`.
- **Prompt injection hardening**: Job descriptions, resumes, and candidate answers are wrapped in `<job_description>`, `<resume>`, and `<candidate_answer>` tags explicitly marked untrusted. Even a successful prompt injection cannot alter routing, bypass Zod schemas, change overall math, or move the verdict beyond ±1 band.
- **Safe resume ingestion**: `POST /api/resume/extract` checks `content-length` before reading body, enforces a `4 MB` / `15 page` limit, detects PDFs by `%PDF-` magic bytes (not file extension or MIME), validates UTF-8 strictly for `.txt`/`.md`, and parses purely in memory with `unpdf` — files are never written to disk.
- **Atomic shared rate limits** (`src/server/http/rateLimit.ts`): Fixed 1-hour windows stored in PostgreSQL `RateLimit` (`upsert` + atomic increment, opportunistic 1% cleanup):
  - `start`: **12/hr** per visitor (includes `/practice`)
  - `turn`: **150/hr** per visitor
  - `voice`: **200/hr** per visitor
  - `upload`: **20/hr** per visitor
  - `github`: **30/hr** per visitor
  - `realtime`: **20/hr** per visitor
  - With `TRUST_PROXY=true`, adds per-IP limits at **5×** the per-visitor allowance using the final entry of `X-Forwarded-For`.
- **Zero-PII structured logging** (`src/server/observability/logger.ts`): Emits JSON lines with `time`, `level`, `event`, `requestId` (mirrored in `X-Request-Id`), timings, and token counts. Candidate answers, resumes, job postings, and Groq raw failure outputs are never logged.

---

## 10. Known Limits

- **No user accounts**: The anonymous cookie is scoped to one browser; clearing cookies loses access to past interviews.
- **Per-visitor rate limits reset with the cookie**: Enable `TRUST_PROXY=true` behind a trusted reverse proxy to add address-level limits.
- **Client-measured speech timings**: `durationMs` and `responseLatencyMs` come from Deepgram word timestamps in the browser, so a visitor could falsify their own metrics.
- **Per-instance model cooldowns**: The 60-second rate-limit cooldown map lives in memory per Node instance; losing it on restart costs at most one extra failed call.
- **Prepared question freshness**: A pre-generated `preparedQuestion` does not see answers given after it was drafted, and is discarded if an interview ends early.
- **Live calls live in one process**: a restart or deploy drops calls in progress. Saved answers are kept and the candidate can rejoin.
- **Live filler counts may be low**: they come from OpenAI's transcript, which can leave out "um" and "uh". Deepgram is asked to keep them.
- **Live transcription needs a trial call**: candidates' words are transcribed by `gpt-transcribe`, the only current OpenAI model that allows voice detection. OpenAI [documents it for WebSocket sessions](https://developers.openai.com/api/docs/guides/realtime-transcription), while live calls use WebRTC. Tests use a fake OpenAI, so make one real call before relying on it.
- **Free-tier quotas & data terms**: Free Gemini/Groq tiers have small quotas and providers may use free-tier inputs to improve their products.

---

## 11. Architecture Decision Records

| ADR                                                       | Summary                                                                            |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| [0001](decisions/0001-postgres-over-graph-checkpoints.md) | Keep interview state in Postgres, not in a LangGraph checkpointer                  |
| [0002](decisions/0002-routing-and-scores-in-code.md)      | Decide routing and totals in TypeScript, not model output                          |
| [0003](decisions/0003-short-lived-speech-tokens.md)       | Stream speech directly from browser with 30-second Deepgram tokens                 |
| [0004](decisions/0004-no-silent-demo-fallback.md)         | Never fall back to scripted demo scoring silently                                  |
| [0005](decisions/0005-one-model-call-per-turn.md)         | One model call per turn with pre-computed follow-up branches and async prefetching |
| [0006](decisions/0006-server-led-live-calls.md)           | Lead live calls from the server, with a voice model that only talks                |
