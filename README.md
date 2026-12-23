<div align="center">

# Verdict

### Job-grounded AI mock interviewer that speaks, adapts to your depth, and proves every score with your own words.

Paste a job posting and your resume. Verdict extracts what the role actually requires, interviews you out loud with live transcription, dynamically climbs or eases off a 3-rung depth ladder, and grades every requirement with verbatim quotes from what you said.

[![Next.js 16.5](https://img.shields.io/badge/Next.js-16.5.3-000000?logo=nextdotjs&logoColor=white)](https://nextjs.org/)
[![React 19](https://img.shields.io/badge/React-19.3.1-149ECA?logo=react&logoColor=white)](https://react.dev/)
[![TypeScript 5](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![LangGraph](https://img.shields.io/badge/LangGraph-1.8.2-1C3C3C)](https://langchain-ai.github.io/langgraphjs/)
[![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Prisma%207-4169E1?logo=postgresql&logoColor=white)](https://www.prisma.io/)
[![Deepgram Nova-3](https://img.shields.io/badge/Deepgram-Nova--3-13EF93?logo=deepgram&logoColor=black)](https://deepgram.com/)
[![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS-4.3.3-06B6D4?logo=tailwindcss&logoColor=white)](https://tailwindcss.com/)
[![CI](https://img.shields.io/badge/CI-GitHub_Actions-2088FF?logo=githubactions&logoColor=white)](.github/workflows/ci.yml)

[Quickstart](#quickstart--local-setup) · [Architecture](#system-architecture) · [Dynamic Workflows](#dynamic-workflows) · [Eraser Diagrams](#architecture--eraserio-diagrams) · [API Reference](#pages--api-reference) · [Scoring & Depth](#scoring-evidence--depth-math) · [Security](#security-privacy--hardening) · [Testing & Evals](#testing-evaluation-suite--ci)

</div>

---

## Why Verdict Is Different

Most "AI mock interviewers" wrap a single chat prompt around a text box and return vague encouragement. Verdict is engineered as a **deterministic state machine** around **structured, evidence-backed LLM calls**:

| Capability                              | How Verdict Implements It                                                                                                                                                                                               |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Job-grounded topics**                 | `roleAnalyst` parses the posting + resume into 4–8 concrete requirements (`must` vs `nice`) with verbatim quotes; `contextLoader` covers must-haves first and repairs paraphrased skills in code.                       |
| **Zero-hallucination citations**        | Every `evidenceQuote`, `jobQuote`, and `resumeQuote` is verified character-for-character against source text via `locateQuote()` — anything invented is silently dropped.                                               |
| **Adaptive 3-rung depth ladder**        | Every topic moves across **Foundations (1) → Applied (2) → Advanced (3)**. Strong answers unlock harder questions; weak answers get a second chance or step down to an easier way in.                                   |
| **Routing & math in TypeScript**        | Models only score individual answers and write prose. Code owns routing (`decideNextAction`), averages, stretch-question protection, WPM, filler detection, latency, and verdict clamping (±1 band).                    |
| **Single-call turn latency**            | Each turn waits for **at most one LLM call**. The evaluator drafts the follow-up inside the scoring call using pre-computed branches, while `after()` speculatively writes the next topic's question in the background. |
| **Recorded voice, zero server audio**   | Browser `AudioWorklet` streams 100 ms `linear16` PCM directly to **Deepgram Nova-3** using a 30-second server-minted token. `DEEPGRAM_API_KEY` never leaves the server, and audio is never stored.                      |
| **Warm, unscored onboarding**           | Opens with a deterministic self-introduction (0 LLM calls, never scored). Candidates can ask to reword a question up to twice per question without losing marks.                                                        |
| **Targeted retry loop**                 | "Practise again" launches a linked session (`practiceOfId`) targeting the weakest requirements first, passing `previousQuestions` to avoid repeats, and charting your score trend.                                      |
| **Multi-provider free-tier resilience** | Uses **Gemini Flash-Lite** with automatic failover to **Groq (`gpt-oss-120b`)**, strict JSON Schema validation, 1 corrective retry, 60 s cooldown on `429`, and `12 s` interactive timeout.                             |
| **Honest offline demo mode**            | Set `LLM_PROVIDERS="scripted"` to run with zero API keys using keyword scoring, clearly labelled as demo mode. Verdict **never** falls back from real AI to demo scoring silently.                                      |

---

## Architecture & Eraser.io Diagrams

Every diagram below is rendered natively in GitHub via Mermaid **and** ships as editable **Eraser.io** diagram-as-code files attached directly in this repository:

| Diagram                             | Editable Eraser.io File                                                          | What It Shows                                                                                                                                               |
| ----------------------------------- | -------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Master System Architecture**      | [`docs/architecture.eraser`](docs/architecture.eraser)                           | Browser, `AudioWorklet`, `src/proxy.ts`, API routes, feature modules, LangGraph, LLM failover, OpenAI Realtime + sideband, Deepgram WSS, GitHub, PostgreSQL |
| **Dynamic Interview Workflow**      | [`docs/eraser/interview-workflow.eraser`](docs/eraser/interview-workflow.eraser) | Full LangGraph `StateGraph`, catalog shortcut, intro phase, single-call `rubricEvaluator`, depth ladder, optimistic commit, `after()` prefetch, retry loop  |
| **Live Voice & Telemetry Sequence** | [`docs/eraser/voice-sequence.eraser`](docs/eraser/voice-sequence.eraser)         | 30 s Deepgram token minting, PCM backlog queue, Nova-3 WSS streaming, 4 s close drain, word timestamps, telemetry submission                                |
| **Database ERD (Prisma 7)**         | [`docs/eraser/database-erd.eraser`](docs/eraser/database-erd.eraser)             | `InterviewSession`, `Message`, `TurnEvaluation`, `FinalReport`, `RateLimit`, self-ref `practiceOf`, `version` optimistic lock                               |
| **Import & Usage Guide**            | [`docs/eraser/README.md`](docs/eraser/README.md)                                 | Step-by-step instructions to open, edit, and export each diagram in [Eraser.io](https://app.eraser.io)                                                      |
| **Deep Architecture Reference**     | [`docs/architecture.md`](docs/architecture.md)                                   | Full design spec, security model, ADRs, and known limits                                                                                                    |

---

## System Architecture

Imports flow strictly in one direction: **`src/app` → `src/features` → `src/server`, `src/shared`**. Code under any `domain/` directory is pure TypeScript with zero I/O or framework imports.

```mermaid
flowchart TB
  subgraph Client["Browser Client"]
    UI["App Router Pages<br/>/ · /interview/[id] · /report/[id] · /history"]
    Worklet["AudioWorklet<br/>public/pcm-worklet.js<br/>(100 ms Int16 PCM)"]
    Transcriber["LiveTranscriber<br/>(backlog queue + Deepgram SDK)"]
    TTS["BrowserSpeechOutput<br/>(sentence-chunked Web Speech API)"]
    Call["RealtimeCall<br/>(WebRTC audio + AudioContext meters)"]
  end

  subgraph Edge["Edge Proxy (src/proxy.ts)"]
    Proxy["verdict_visitor (httpOnly cookie)<br/>x-verdict-visitor (overwritten)<br/>Per-request CSP nonce"]
  end

  subgraph Server["Next.js 16.5 App Server (stateless, except for live calls)"]
    API["Thin Route Handlers<br/>src/app/api/*<br/>parseBody · enforceRateLimit · respond"]
    Svc["Feature Services<br/>src/features/interview/server/service.ts"]
    Live["Live calls<br/>liveCalls.ts · Conductor<br/>(one per call, held in this process)"]
    Graph["LangGraph StateGraph<br/>(No checkpointer — hydrated per request)"]
    Domain["Pure Domain Rules<br/>depth · scoring · telemetry · roleProfile · roleFit"]
    Port["InterviewLlm Port<br/>aiInterviewer.ts | scripted/"]
    Infra["Infrastructure (src/server/*, src/lib/*)<br/>db · llm · speech · realtime · http · observability · config · GitHub"]
  end

  subgraph Data["Shared Persistence"]
    PG[("PostgreSQL<br/>(Prisma 7 + @prisma/adapter-pg)")]
  end

  subgraph External["External APIs"]
    Gemini["Google Gemini API<br/>gemini-3.5-flash-lite (Primary)"]
    Groq["Groq API<br/>openai/gpt-oss-120b (Failover)"]
    DG["Deepgram API & WSS<br/>nova-3 streaming STT"]
    OAI["OpenAI Realtime<br/>gpt-realtime-2.1-mini"]
    GH["GitHub REST API<br/>public repositories and READMEs"]
  end

  UI -->|HTTPS| Proxy --> API
  API --> Svc --> Graph --> Domain
  API --> Live --> Domain
  Graph --> Port --> Infra
  API -.->|"after() non-blocking"| Svc
  Infra --> PG
  Infra -->|1st choice| Gemini
  Infra -.->|"failover + 60s cooldown"| Groq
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

## Dynamic Workflows

### 1. End-to-End Interview Lifecycle (LangGraph `StateGraph`)

Postgres is the **single source of truth** — there is no LangGraph checkpointer. On every request, `service.ts` hydrates `InterviewState` from Postgres, invokes `buildInterviewGraph(llm)` until control returns to the candidate, and atomically commits changes inside a single `$transaction`.

```mermaid
flowchart LR
  START((START)) --> Entry{routeEntry}
  Entry -->|"topics.length === 0"| Role[roleAnalyst]
  Entry -->|"!introduced"| IntroListen[introductionListener]
  Entry -->|"introduced"| Eval[rubricEvaluator]
  Entry -->|"endRequested"| Report[reportGenerator]

  Role -->|"verified RoleProfile<br/>(catalog shortcut = 0 LLM calls)"| Loader[contextLoader]
  Loader -->|"aligned Topics<br/>(must-haves first)"| Ask[interviewerNode]
  IntroListen -->|"introduced = true<br/>(never scored)"| Ask

  Eval -->|"clarification &lt; 2<br/>(never scored)"| Ask
  Eval -->|"follow_up / go_deeper / next_topic"| Ask
  Eval -->|"finish"| Report

  Ask -->|"pendingAnswers &gt; 0<br/>(tests / batch mode)"| NextLoop{introduced?}
  NextLoop -->|no| IntroListen
  NextLoop -->|yes| Eval
  Ask -->|"await candidate"| END1((END))
  Report --> END2((END))
```

| Node                      | Responsibility                                                                                                                                                                                                                                          | LLM Calls               |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| `roleAnalyst`             | Uses built-in catalog if title is known **and** no JD/resume pasted; otherwise calls `llm.analyseRole()` and verifies verbatim quotes with `verifyProfile()`.                                                                                           | `0` (catalog) or `1`    |
| `contextLoader`           | Plans `3`, `5`, or `7` topics via `llm.planTopics()`, validates must-have coverage with `planProblem()` (1 corrective retry), then runs `alignTopics()` in code.                                                                                        | `1`                     |
| `interviewerNode` (intro) | Emits a warm, deterministic introduction via `introductionFor(position)`. Skipped on targeted practice retries (`introduced: true`).                                                                                                                    | `0`                     |
| `introductionListener`    | Appends the candidate's self-introduction to the transcript and flips `introduced = true`. Never scored.                                                                                                                                                | `0`                     |
| `rubricEvaluator`         | Skips score on `answer.skipped` (`rule: skipped`, all 1s). Otherwise pre-computes `{ missing, thin, good }` follow-up branches and calls `llm.evaluate()` once to classify (`answer` vs `clarification`), score, quote, coach, and draft the next line. | `0` (skip) or `1`       |
| `interviewerNode` (turn)  | Uses the evaluator's drafted `followUp`, or consumes `preparedQuestion` if `topicIndex` matches, or falls back to `llm.askQuestion()`. Cleans markdown with `toSpeakable()`.                                                                            | `0` (hit) or `1` (miss) |
| `reportGenerator`         | Filters stretch questions via `countedEvaluations()`, computes `overallScore` + speech averages in TS, calls `llm.synthesizeReport()`, and clamps `verdictBand` to ±1 band via `reconcileBand()`.                                                       | `1`                     |

> **Graph recursion guard:** `RECURSION_LIMIT = MAX_TOPICS * (MAX_FOLLOW_UPS + 1) * (MAX_CLARIFICATIONS + 1) * 2 + 7` = `133`.

---

### 2. Adaptive 3-Rung Depth Ladder

Every topic climbs three difficulty rungs (`src/features/interview/domain/depth.ts`). Topic `0` always opens at **Foundations (1)**; later topics open at **Applied (2)** (except for **Junior**, which always opens at **1**). Each topic allows at most **`MAX_FOLLOW_UPS = 2`** follow-ups (3 scored answers max).

```mermaid
stateDiagram-v2
  direction LR
  [*] --> R1: Topic 0 or Junior
  [*] --> R2: Later topics (Mid / Senior / Staff)

  state "1 · Foundations\n(Behavioral: Example)" as R1
  state "2 · Applied\n(Behavioral: Own role)" as R2
  state "3 · Advanced\n(Behavioral: Reflection)" as R3

  R1 --> R2: solidity >= 3 (go_deeper)
  R2 --> R3: solidity >= 3 (go_deeper)

  R1 --> R1: solidity <= 2, 1st miss (follow_up)
  R2 --> R2: solidity == 2, 1st miss (follow_up)
  R3 --> R3: solidity == 2, 1st miss (follow_up)

  R3 --> R2: solidity == 1 or 2nd miss (follow_up)
  R2 --> R1: solidity == 1 or 2nd miss (follow_up)

  R1 --> [*]: skip / max follow-ups / no unasked rung
  R2 --> [*]: skip / max follow-ups / no unasked rung
  R3 --> [*]: skip / pass at top / max follow-ups
```

Where **`solidity = min(depthScore, accuracyScore)`** and **`PASSING = 3`** (because confident misinformation is not knowledge):

| Answer Solidity       | First Attempt on Rung                                                               | Second Attempt on Rung (or Rung Below Already Asked)                    |
| --------------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| **3–5 (Pass)**        | `go_deeper` → `difficulty + 1` (if `< 3` and unasked), else leave topic             | Leave topic                                                             |
| **2 (Thin)**          | `follow_up` → same `difficulty` (second chance)                                     | `follow_up` → `difficulty - 1` (if `> 1` and unasked), else leave topic |
| **1 (Missing/Wrong)** | `follow_up` → `difficulty - 1` (if `> 1` and unasked), else retry same `difficulty` | Leave topic                                                             |
| **Skipped**           | Leave topic immediately (scored `1/1/1/1`, `rule: skipped`, 0 LLM calls)            | —                                                                       |

**Clarification loop:** If the candidate asks to repeat or reword the question (up to `MAX_CLARIFICATIONS = 2` per question), no score is recorded and `interviewerNode` rephrases it simply without giving away the answer.

---

### 3. Single-Model-Call Turn Engine & Speculative Prefetching

Most LLM apps force candidates to wait through two sequential model calls per turn (score → generate next question). Verdict cuts turn latency in half using pre-computed routing branches and Next.js `after()` prefetching:

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant API as POST /api/interview/turn
  participant Svc as interview/server/service.ts
  participant LLM as LLM (12s timeout)
  participant DB as PostgreSQL

  B->>API: { action: "answer", sessionId, questionId, answer, speech? }
  API->>API: parseBody() + enforceRateLimit("turn")
  API->>Svc: takeTurn(input, visitorId)
  Svc->>DB: Load session + messages + evaluations
  Note over Svc: Check ownership (404), IN_PROGRESS (409), questionId match (409)
  Note over Svc: Pre-compute followUps = { missing: stepAfter(1), thin: stepAfter(2), good: stepAfter(3) }
  Svc->>LLM: 1 CALL: llm.evaluate(answer + followUps)
  LLM-->>Svc: { kind, evidenceQuote, scores, feedback, strongerAnswer, ack, followUp }
  Note over Svc: locateQuote() verifies quote verbatim<br/>decideNextAction() chooses route in TS<br/>next_topic? Reuses preparedQuestion if ready
  Svc->>DB: $transaction UPDATE WHERE id & version & IN_PROGRESS (version + 1)
  DB-->>Svc: Atomic commit (409 if lost race)
  Svc-->>API: Updated SessionView
  API-->>B: 200 OK SessionView

  rect rgb(235, 248, 240)
    Note over API,DB: Non-blocking post-response work (next/server after())
    API->>Svc: prepareNextQuestion(sessionId, visitorId)
    Svc->>LLM: llm.askQuestion(mode="prepare_topic", topicIndex + 1)
    LLM-->>Svc: Next topic transition + opening question
    Svc->>DB: UPDATE WHERE id & topicIndex & IN_PROGRESS (NO version bump)
  end
```

- **Opening intro:** `0` model calls
- **Clarification / follow-up / go deeper:** `1` model call
- **Topic advance (prefetch hit):** `1` model call
- **Topic advance (prefetch miss):** `2` model calls (falls back transparently)
- **Final turn (finishing):** `2` model calls (`evaluate` + `synthesizeReport`)

---

### 4. Multi-Provider LLM Failover, Schema Repair & Cooldown

```mermaid
flowchart TD
  Task["StructuredTask<T><br/>schema · system · prompt · temp · timeoutMs · check?"] --> Ready["Filter configuredModels()<br/>Skip providers in 60s rate-limit cooldown<br/>(fall back to all if every provider is cooling)"]
  Ready --> Pick["Pick next provider in LLM_PROVIDERS order<br/>(default: gemini → groq)"]
  Pick --> Json["Convert Zod → JSON Schema<br/>Groq also runs withoutLimits()"]
  Json --> Try1["Call provider (Attempt 1)"]
  Try1 --> Parse{"Valid JSON +<br/>Zod.safeParse()?"}
  Parse -->|yes| SoftCheck{"Optional check(value)<br/>e.g. verbatim quote / must-have coverage"}
  SoftCheck -->|null| Done["Return { value, model }"]
  SoftCheck -->|"complaint"| Retry{"Attempt < 2?"}
  Parse -->|"parse / schema error"| Retry
  Retry -->|yes| Try2["Corrective retry with exact error appended"] --> Parse
  Retry -->|no| HasUsable{"Parsed valid JSON<br/>earlier?"}
  HasUsable -->|yes| Done
  HasUsable -->|no| Failover["Log llm.model_failed<br/>Move to next provider"]
  Try1 -->|"429 rate_limited"| Cool["Mark provider cooling for 60s"] --> Failover
  Try1 -->|"4xx / 5xx / timeout"| Failover
  Failover --> More{"Another provider<br/>configured?"}
  More -->|yes| Pick
  More -->|no| Error["Throw ModelError → HTTP 502 / 503<br/>(NEVER falls back to scripted demo)"]
```

- **Primary:** `gemini-3.5-flash-lite` via `@google/genai` (native `responseJsonSchema`, `retryOptions: { attempts: 2, maxDelay: 2 }`).
- **Failover:** `openai/gpt-oss-120b` via Groq Chat Completions (`reasoning_effort: "low"`, `strict: true` JSON schema with `withoutLimits()` moving numeric/length bounds into field descriptions).
- **Timeouts:** `12_000 ms` interactive (`evaluate`, `askQuestion`); `30_000 ms` background/setup (`analyseRole`, `planTopics`, `synthesizeReport`).
- **Model provenance:** `TurnEvaluation.evaluatedBy` records the exact model ID per answer, so mid-interview failover is visible on the final report.

---

### 5. Real-Time Voice Pipeline & Speech Telemetry

```mermaid
sequenceDiagram
  autonumber
  participant Mic as Microphone + AudioWorklet
  participant B as LiveTranscriber (Browser)
  participant API as Next.js Server
  participant DG as Deepgram Nova-3

  Note over B: BrowserSpeechOutput reads AI question sentence-by-sentence<br/>Records questionEndedAt when speech finishes
  Mic->>B: 100 ms linear16 PCM chunks + RMS level (public/pcm-worklet.js)
  Note over B: Buffers chunks in backlog[] until WSS opens (zero clipped first words)
  B->>API: POST /api/deepgram/token { sessionId }
  Note over API: Verifies owner + IN_PROGRESS + 200/hr voice rate limit
  API->>DG: auth.v1.tokens.grant({ ttl_seconds: 30 })
  DG-->>API: { access_token }
  API-->>B: 200 { accessToken }
  B->>DG: WSS wss://api.deepgram.com (Bearer accessToken, nova-3, interim_results, endpointing=300, filler_words=true)
  B->>DG: Flush backlog[] chunks
  loop While speaking
    Mic->>DG: sendMedia(pcm)
    DG-->>B: Results (interim / is_final / speech_final + word timestamps)
    Note over B: transcriptState.ts → locked / segment / interim<br/>Tracks firstWordStart & lastWordEnd
  end
  B->>Mic: flush worklet + release tracks
  B->>DG: CloseStream (wait up to 4,000 ms for trailing words)
  DG-->>B: Final Results
  B->>API: POST /api/interview/turn { answer, speech: { durationMs, responseLatencyMs } }
```

- **`DEEPGRAM_API_KEY` stays strictly on the server** — the browser only receives a 30-second token scoped to an active interview.
- **No silent reconnects (`reconnectAttempts: 0`)** — reconnecting would reset word timestamps to zero; drops surface cleanly with every word captured so far.
- **Filler word accuracy (`countFillerWords`)** — detects `um`, `uh`, `uhm`, contextual `like`, and contextual `you know` while ignoring meaningful uses (`"would like"`, `"looks like"`, `"do you know"`). Splits on punctuated pauses so `", like"` is always counted.
- **TTS resilience (`BrowserSpeechOutput`)** — splits text into individual sentences to dodge Chrome's ~15-second utterance cutoff, prefers natural/premium English voices, and includes a `3 s` start timeout + length-scaled safety ceiling.

---

### Live Conversation (OpenAI Realtime over WebRTC)

```mermaid
sequenceDiagram
  autonumber
  participant B as Browser
  participant S as Next.js Server
  participant O as OpenAI Realtime
  participant P as PostgreSQL
  participant G as Gemini

  B->>S: POST /api/realtime/session { sessionId, sdpOffer }
  S->>O: Mint short-lived key, then forward the offer
  O-->>S: SDP answer + call_id (Location header)
  S->>O: Join the same call over a WebSocket (sideband)
  S-->>B: { sdpAnswer } (never a key)
  B->>O: Microphone and interviewer audio over WebRTC
  loop Every reply
    O-->>S: Transcript + forced assess_reply tool call
    Note over S: decideNextAction picks the next step
    S->>O: What to say next
    S->>P: Reply + next question in one transaction
  end
  B->>S: POST /api/interview/[id]/finish
  S->>O: Hang up
  S->>G: Score the saved transcript
  S->>P: TurnEvaluation rows + FinalReport
```

#### Two ways to hold a spoken interview

|                             | Recorded answers (STT → LLM → TTS)        | Live conversation (Realtime + sideband)                     |
| --------------------------- | ----------------------------------------- | ----------------------------------------------------------- |
| Path                        | Deepgram → Gemini/Groq → browser speech   | One speech-to-speech model, straight to the browser         |
| Delay                       | Three steps in a row after each answer    | No separate transcription or speech step before the reply   |
| Interrupting                | No, one answer at a time                  | Yes                                                         |
| Who picks the next question | `decideNextAction`                        | `decideNextAction`, from the voice model's rough reading    |
| Scoring                     | After every answer                        | Once at the end, from the saved transcript                  |
| Cost                        | Lower: short text calls and transcription | Higher: audio in and out for the whole call                 |
| Hosting                     | Any instance can take any request         | Needs a long-running Node server that holds the call        |
| If it fails                 | Continue by typing                        | Reconnect, record answers, or type, with saved answers kept |

**Why audio only, with no avatar:** a video avatar adds a second paid stream and another step before the candidate hears
anything, and nothing about it is scored. Rings and a waveform driven by the real audio show who is speaking instead.

---

### 6. Targeted Practice & Score Trend Loop

```mermaid
flowchart LR
  Report["Completed FinalReport"] --> Fit["assessRoleFit()<br/>strong (>=3.5) · developing (2.5–3.4)<br/>gap (&lt;2.5) · untested"]
  Fit --> Skills["skillsToPractise()<br/>1. gaps & developing (lowest score first)<br/>2. untested must-haves"]
  Skills --> Btn["POST /api/interview/[id]/practice"]
  Btn --> NewSess["New InterviewSession<br/>practiceOfId = old.id<br/>reuses roleProfile<br/>introduced = true (skips intro)<br/>passes previousQuestions[]"]
  NewSess --> Prefetch["after() -> prepareNextQuestion()"]
  NewSess --> Complete["Complete retry"]
  Complete --> Trend["/history → trendForMainRole()<br/>Score trend line chart (Recharts)"]
```

---

## Job Families, Levels, Rounds & Competencies

### Built-In Catalog (`src/features/position/catalog.ts`)

Pasting a job description or resume works for **any** job title. Picking a listed title with no JD/resume uses the built-in catalog at **zero model cost**:

| Job Family              | Suggested Titles                               | Technical Skills (First 3 = Must-Have)                                                                            |
| ----------------------- | ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| **Backend**             | `Backend Engineer`                             | API design, Database indexing, Caching, Message queues, Failure handling                                          |
| **Frontend**            | `Frontend Engineer`                            | Rendering, State management, Web performance, Accessibility, Browser security                                     |
| **Full stack**          | `Full Stack Engineer`                          | API design, State management, Database indexing, Web performance, Browser security                                |
| **Mobile**              | `iOS Engineer`, `Android Engineer`             | App lifecycle, Offline and sync, Mobile performance, Navigation and state, Release management                     |
| **Data**                | `Data Engineer`                                | Data modelling, SQL and query tuning, Pipeline orchestration, Data quality, Batch and streaming                   |
| **Machine learning**    | `Machine Learning Engineer`                    | Model evaluation, Feature engineering, Training and overfitting, Model serving, Monitoring and drift              |
| **DevOps and SRE**      | `DevOps Engineer`, `Site Reliability Engineer` | Delivery pipelines, Containers, Observability, Infrastructure as code, Incident response                          |
| **Security**            | `Security Engineer`                            | Threat modelling, Authentication and authorization, Browser security, Vulnerability management, Incident response |
| **Quality engineering** | `QA Engineer`                                  | Test strategy, Test automation, Flaky tests, API testing, Release management                                      |
| **Software (fallback)** | Any unlisted title                             | API design, Debugging, Test strategy, Code quality, Failure handling                                              |

### Levels & Expected Depth

| Level    | Experience | Starting Rung (Topic 0 / Later) | Expected Depth    |
| -------- | ---------- | ------------------------------- | ----------------- |
| `junior` | 0–2 years  | `1` / `1`                       | `1` (Foundations) |
| `mid`    | 2–5 years  | `1` / `2`                       | `2` (Applied)     |
| `senior` | 5–8 years  | `1` / `2`                       | `3` (Advanced)    |
| `staff`  | 8+ years   | `1` / `2`                       | `3` (Advanced)    |

### Interview Rounds

| Round           | Default Focus / Skills                                                                | Question Kinds Used                                        |
| --------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------- |
| `technical`     | Job family skills (from JD or catalog)                                                | `concept`, `scenario`, `debugging`, `design`, `experience` |
| `system_design` | Requirements & estimation, Partitioning, Consistency, Real-time delivery, Reliability | Architecture & scale aspects                               |
| `algorithms`    | Hash maps, Two pointers & windows, Trees & traversal, Graphs, Dynamic programming     | Spoken approach, complexity, edge cases (no code editor)   |
| `behavioral`    | Ownership, Disagreement, Learning from failure, Prioritisation, Helping others grow   | `experience` (real past situations)                        |

---

## Scoring, Evidence & Depth Math

Every answer is scored `1–5` across four dimensions. For behavioural rounds, the labels adapt while the underlying schema stays fixed:

| Schema Field     | Technical / Design / Algorithms | Behavioural |
| ---------------- | ------------------------------- | ----------- |
| `depthScore`     | Technical depth                 | Specifics   |
| `accuracyScore`  | Accuracy                        | Relevance   |
| `clarityScore`   | Clarity                         | Clarity     |
| `tradeoffsScore` | Trade-offs                      | Reflection  |

Key pure-TypeScript formulas (`src/features/interview/domain/scoring.ts` and `depth.ts`):

- **Answer solidity**: $\text{solidity}(e) = \min(\text{depthScore},\ \text{accuracyScore})$
- **Turn average**: rounded to 1 decimal across all 4 competency scores.
- **Stretch protection (`countedEvaluations`)**: A question with `difficulty > expectedDepth(level)` is a **stretch**. It is only included in the overall or requirement score if its average is **≥** the average of the candidate's non-stretch answers on that same skill — stretch questions can lift your score, never drag it down.
- **Depth reached per skill (`depthReached`)**: Highest `difficulty` (`1–3`, or `0` if none) where `solidity >= 3` **and** single-turn average `>= 2.5` (`GAP_BELOW`).
- **Role-fit status (`assessRoleFit`)**: `strong` (`>= 3.5`), `developing` (`2.5–3.4`), `gap` (`< 2.5`), or `untested` (`0` answers).
- **Overall verdict band & ±1 clamp (`bandForScore`, `reconcileBand`)**:

| Score Range | Anchor Verdict Band | Allowed Model Adjustment           |
| ----------- | ------------------- | ---------------------------------- |
| `4.3 – 5.0` | **Strong Hire**     | Strong Hire or Hire                |
| `3.5 – 4.2` | **Hire**            | Strong Hire, Hire, or Lean No Hire |
| `2.5 – 3.4` | **Lean No Hire**    | Hire, Lean No Hire, or No Hire     |
| `1.0 – 2.4` | **No Hire**         | Lean No Hire or No Hire            |

- **Verbatim quote verification (`src/shared/lib/evidence.ts`)**: `locateQuote(source, quote)` tokenizes ignoring case, punctuation, and whitespace, then slices the **original source characters** back out. Quotes not actually present in the answer, posting, or resume are dropped.

---

## Pages & API Reference

### App Router Pages

| Route             | Purpose                                                                                                                                                                                                                                                                                                    |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/`               | Setup form (job title, company, level, round, topic count `3`/`5`/`7`, JD paste, GitHub project preview, resume upload/paste, how you'll talk), example feedback card, recent 5 interviews, link to seeded sample report                                                                                   |
| `/interview/[id]` | Interview room. Live call: voice activity rings and waveforms (`AudioContext`), mute, collapsible transcript, End & grade. Recorded or typed: lobby, topic progress, current depth badge, voice recorder (`LiveTranscriber`) with live level meter, text answer box, skip/reword/end actions, TTS playback |
| `/report/[id]`    | Executive verdict card, depth narrative summary, speech KPIs, role-fit table, GitHub project coverage, "Practise again" button, competency radar & turn bar charts (Recharts), coaching bullets, answer-by-answer breakdown with verbatim yellow highlights, Markdown download                             |
| `/history`        | Last 100 interviews for the current visitor, Recharts score trend line for the most-practised role (appears after 2+ completed sessions), delete button                                                                                                                                                    |

### API Endpoints

Every JSON endpoint validates input with Zod (`parseBody`), scopes ownership by `visitorId`, wraps execution in `respond()`, and attaches an `X-Request-Id` header.

| Method & Path                       | Rate Limit | Request / Behavior                                                                                                                                                                      | Responses                                                                        |
| ----------------------------------- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| `POST /api/interview/start`         | `12/hr`    | `{ title, company?, level, round, jobDescription?, resume?, topicCount?: 3\|5\|7 }`. Runs `roleAnalyst → contextLoader → intro`.                                                        | `200 SessionView`, `400`, `429`, `502`/`503`                                     |
| `POST /api/interview/turn`          | `150/hr`   | Discriminated union on `action`: `answer` (`sessionId, questionId, answer, speech?`), `skip` (`sessionId, questionId`), or `end` (`sessionId`). Schedules `after(prepareNextQuestion)`. | `200 SessionView`, `400`, `404`, `409` (stale/race/finished), `429`, `502`/`503` |
| `GET /api/interview/[id]`           | —          | Returns session if owned by visitor **or** public sample (`visitorId === null`). Strips JD and resume text from response.                                                               | `200 SessionView`, `404`                                                         |
| `DELETE /api/interview/[id]`        | —          | Deletes session only if owned by visitor (cascades messages, evaluations, report).                                                                                                      | `200 { deleted: true }`, `404`                                                   |
| `POST /api/interview/[id]/practice` | `12/hr`    | Creates targeted retry of completed interview (`practiceOfId`), weakest skills first, `previousQuestions` excluded, skips intro. Schedules `after(prepareNextQuestion)`.                | `200 SessionView`, `404`, `409`, `429`                                           |
| `GET /api/interview/[id]/export`    | —          | Downloads completed report as Markdown (`verdict-YYYY-MM-DD.md`).                                                                                                                       | `200 text/markdown`, `404`                                                       |
| `POST /api/candidate/github`        | `30/hr`    | `{ profile }`: a GitHub username or profile URL. Returns the public projects the interviewer will know about.                                                                           | `200 GithubBrief`, `400`, `404`, `429`, `502`                                    |
| `POST /api/realtime/session`        | `20/hr`    | `{ sessionId, sdpOffer }`. Places the live call and joins it from the server.                                                                                                           | `200 { sdpAnswer, minutes }`, `404`, `409`, `429`, `502`/`503`                   |
| `POST /api/interview/[id]/finish`   | `150/hr`   | Hangs up, scores the saved transcript and writes the report. Safe to repeat.                                                                                                            | `200 SessionView`, `404`, `409`, `429`, `502`/`503`                              |
| `POST /api/interview/[id]/fallback` | `150/hr`   | `{ transportMode }`. Continues a live interview with recorded or typed answers, from the same question.                                                                                 | `200 SessionView`, `404`, `409`, `429`, `502`/`503`                              |
| `POST /api/deepgram/token`          | `200/hr`   | `{ sessionId }`. Requires owned `IN_PROGRESS` session. Mints 30 s Deepgram streaming token.                                                                                             | `200 { accessToken }`, `404`, `429`, `502`/`503`                                 |
| `POST /api/resume/extract`          | `20/hr`    | `multipart/form-data` with `file` (PDF/TXT/MD, max `4 MB`, max `15` pages). Checks `%PDF-` magic bytes; parses in memory with `unpdf`.                                                  | `200 { text }`, `400`, `413`, `415`, `422`, `429`                                |
| `GET /api/health`                   | —          | Runs `SELECT 1` against PostgreSQL (`force-dynamic`).                                                                                                                                   | `200 { status: "ok" }`, `503 { status: "unavailable" }`                          |

---

## Database Schema (PostgreSQL / Prisma 7)

Prisma client is generated to `src/generated/prisma` (git-ignored, regenerated on `postinstall`). Full editable diagram: [`docs/eraser/database-erd.eraser`](docs/eraser/database-erd.eraser).

```mermaid
erDiagram
  InterviewSession ||--o{ Message : "has (Cascade)"
  InterviewSession ||--o{ TurnEvaluation : "has (Cascade)"
  InterviewSession ||--o| FinalReport : "produces (Cascade)"
  InterviewSession ||--o{ InterviewSession : "practiceOf (SetNull)"
  Message ||--o| TurnEvaluation : "scored by (Cascade)"

  InterviewSession {
    string id PK
    string visitorId "null = public sample"
    string practiceOfId FK
    string positionTitle
    string domain
    string level
    string round
    json roleProfile
    string evaluator
    enum status "IN_PROGRESS | COMPLETED"
    json topics
    int topicIndex
    int followUpCount
    int difficulty "1..3"
    int clarifications "0..2"
    boolean introduced
    int maxTopics "3 | 5 | 7"
    json preparedQuestion "speculative cache"
    int version "optimistic lock"
    string transportMode "realtime | deepgram_stt | text_demo"
    string githubUsername
    json candidateContext "public GitHub projects"
    string realtimeCallId "the call allowed to write"
    datetime startedAt
    datetime endedAt
  }
  Message {
    string id PK
    string sessionId FK
    enum role "AI | CANDIDATE"
    int sequence "unique per session"
    int audioDurationMs "spoken only"
    string transcriptSource
    int topicIndex "live calls"
    int difficulty "live calls"
    int solidity "live calls"
    int wordCount
    int fillerWordCount
    int responseLatencyMs "spoken only"
    boolean skipped
  }
  TurnEvaluation {
    string id PK
    string sessionId FK
    string messageId FK "unique"
    string topic
    string skill
    int depthScore "1..5"
    int accuracyScore "1..5"
    int clarityScore "1..5"
    int tradeoffsScore "1..5"
    string evidenceQuote
    string evaluatedBy "actual model id"
    int difficulty "1..3"
    enum nextAction "follow_up | go_deeper | next_topic | finish"
  }
  FinalReport {
    string id PK
    string sessionId FK "unique"
    float overallScore "1.0..5.0"
    enum verdictBand "STRONG_HIRE | HIRE | LEAN_NO_HIRE | NO_HIRE"
    string summary
    json strengths
    json weakAreas
    json nextSteps
    float avgWpm
    int totalFillerWords
    int avgResponseLatencyMs
  }
  RateLimit {
    string key PK
    datetime windowStart PK
    int count
  }
```

---

## Security, Privacy & Hardening

- **Anonymous isolation (`src/proxy.ts`)**: Assigns a random UUID in `verdict_visitor` (`httpOnly`, `sameSite: lax`, `secure` over HTTPS, 1-year TTL). `x-verdict-visitor` is overwritten on every inbound request to prevent spoofing. Accessing someone else's session ID returns `404`.
- **Nonce-based CSP & headers**: Generates a per-request cryptographic nonce for `script-src`, limits `connect-src` to `'self' wss://api.deepgram.com`, sets `frame-ancestors 'none'`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, `Permissions-Policy: microphone=(self), camera=(), geolocation=()`, and `HSTS`.
- **Prompt injection containment**: Job descriptions, resumes, and answers are isolated inside `<job_description>`, `<resume>`, and `<candidate_answer>` tags marked untrusted. Routing, JSON schemas, totals, and verdict band clamping are enforced strictly in TypeScript.
- **Zero-PII structured logs**: JSON lines on stdout/stderr carry `requestId`, event names, latency, and token counts — **never** answers, resumes, job postings, or raw Groq failure payloads.
- **Safe uploads**: `POST /api/resume/extract` rejects >4 MB before reading the body, checks `%PDF-` magic bytes (not file extensions/MIME), enforces strict UTF-8 on `.txt`/`.md`, limits PDFs to 15 pages, and never writes uploaded files to disk.
- **Shared atomic rate limits**: Fixed 1-hour windows in PostgreSQL `RateLimit` (`upsert` + increment). Enable `TRUST_PROXY=true` behind a proxy to add per-IP limits at **5×** the per-visitor allowance.
- **Data boundary**: Job descriptions and resumes are persisted on `InterviewSession` for graph turns and practice retries, but stripped from `toView()` and **never sent back to the browser**.

---

## Repository Map

```text
RoundOne/
├── docs/
│   ├── architecture.md                 # Deep technical architecture spec
│   ├── architecture.eraser             # Master Eraser.io architecture diagram
│   ├── eraser/
│   │   ├── README.md                   # Eraser.io import/export guide
│   │   ├── interview-workflow.eraser   # LangGraph + depth ladder workflow
│   │   ├── voice-sequence.eraser       # Deepgram live streaming sequence
│   │   └── database-erd.eraser         # Prisma 7 PostgreSQL ERD
│   └── decisions/                      # ADRs 0001–0006
├── prisma/
│   ├── schema.prisma                   # 5 models, 4 enums, 9 migrations
│   └── seed.ts                         # Seeds one public sample report
├── public/
│   └── pcm-worklet.js                  # AudioWorklet: Float32 -> 100 ms Int16 PCM
├── scripts/
│   └── evaluate.ts                     # Runs 10 sample interviews (--live for real LLMs)
├── src/
│   ├── proxy.ts                        # Visitor cookie + CSP nonce proxy
│   ├── app/                            # Next.js App Router pages & thin API routes
│   │   ├── page.tsx                    # Setup form & recent interviews
│   │   ├── interview/[id]/page.tsx     # Live voice/text interview room
│   │   ├── report/[id]/page.tsx        # Evidence-backed scorecard & charts
│   │   ├── history/page.tsx            # Past interviews & score trend
│   │   └── api/                        # 12 route files: health, candidate, realtime, deepgram, resume, interview/*
│   ├── features/
│   │   ├── interview/                  # domain (pure), graph (LangGraph), realtime (Conductor), llm (port + prompts + scripted), server, components
│   │   ├── position/                   # catalog, roleProfile (pure), extractText, ResumeUpload, Scorecard
│   │   ├── report/                     # roleFit (pure), turns, markdown export, Recharts components
│   │   ├── history/                    # domain (score trend), list, delete, practise button
│   │   └── voice/                      # RealtimeCall, VoiceOrb, LiveTranscriber, BrowserSpeechOutput, transcriptState, VoiceRecorder
│   ├── lib/                            # Public GitHub projects, profile adapter interface
│   ├── server/                         # Domain-agnostic infra: config, db, http, llm, realtime, observability, speech
│   ├── shared/                         # Cross-feature UI & helpers (locateQuote, requestJson)
│   └── evals/                          # 10 sample interviews + independent routing invariant checker
└── tests/
    ├── unit/                           # Pure logic, graph, LLM, voice, PDF, schema tests (no DB/network)
    ├── integration/                    # Service & rate limit tests against verdict_test Postgres DB
    └── e2e/                            # Playwright tests on built app (text, mocked Deepgram voice, mocked OpenAI WebRTC peer)
```

---

## Configuration & Environment Variables

Copy `.env.example` to `.env`:

| Variable                | Default                     | Required    | Description                                                                              |
| ----------------------- | --------------------------- | ----------- | ---------------------------------------------------------------------------------------- |
| `DATABASE_URL`          | —                           | **Yes**     | PostgreSQL connection string (e.g. `postgresql://USER@localhost:5432/verdict`)           |
| `LLM_PROVIDERS`         | `gemini,groq`               | No          | Comma-separated failover order (`gemini`, `groq`, or `scripted` for offline demo)        |
| `GEMINI_API_KEY`        | —                           | One AI key* | Google AI Studio key ([aistudio.google.com/apikey](https://aistudio.google.com/apikey))  |
| `GEMINI_MODEL`          | `gemini-3.5-flash-lite`     | No          | Gemini model ID supporting structured JSON schema                                        |
| `GROQ_API_KEY`          | —                           | One AI key* | Groq Console key ([console.groq.com/keys](https://console.groq.com/keys))                |
| `GROQ_MODEL`            | `openai/gpt-oss-120b`       | No          | Groq model ID supporting strict JSON schema                                              |
| `DEEPGRAM_API_KEY`      | —                           | No          | Optional — enables voice mode. Must have **Member** permission or higher to mint tokens. |
| `OPENAI_API_KEY`        | —                           | No          | Enables live conversations. Server only.                                                 |
| `OPENAI_REALTIME_MODEL` | `gpt-realtime-2.1-mini`     | No          | `gpt-realtime-2.1-mini` or `gpt-realtime-2.1`                                            |
| `OPENAI_BASE_URL`       | `https://api.openai.com/v1` | No          | Only for a regional endpoint or a gateway                                                |
| `GITHUB_TOKEN`          | —                           | No          | Raises GitHub's limit for reading public projects. Needs no scopes.                      |
| `TRUST_PROXY`           | `false`                     | No          | Set `true` only behind a reverse proxy appending client IP to `X-Forwarded-For`          |
| `LOG_LEVEL`             | `info`                      | No          | `debug`, `info`, `warn`, or `error` (structured JSON lines)                              |

_\*Set either `GEMINI_API_KEY`, `GROQ_API_KEY`, or both (with both, each covers for the other). For zero-key evaluation, set `LLM_PROVIDERS="scripted"`._

---

## Quickstart & Local Setup

**Prerequisites:** Node.js `22.12+` (or `24+`) and local PostgreSQL (`brew install postgresql && brew services start postgresql`).

```sh
# 1. Install dependencies (postinstall runs prisma generate)
npm install

# 2. Configure environment variables
cp .env.example .env
# Set DATABASE_URL, then add your API keys. No keys? Set LLM_PROVIDERS="scripted".

# 3. Create database, apply migrations, and optionally seed a public sample report
createdb verdict
npm run db:migrate
npm run db:seed

# 4. Start the development server
npm run dev
```

Open `http://localhost:3000`. If you ran `npm run db:seed`, click **See a sample report** on the home page to inspect a finished report immediately.

After pulling new code, run `npm run db:migrate` again before starting the app.

### Which keys turn on what

| In `.env`                            | What you get                                                                          |
| ------------------------------------ | ------------------------------------------------------------------------------------- |
| No keys, `LLM_PROVIDERS="scripted"`  | Offline demo: fixed questions, typed answers, keyword scoring. Labelled as a demo     |
| `GEMINI_API_KEY` (or `GROQ_API_KEY`) | Real questions and scoring, with typed answers                                        |
| … and `DEEPGRAM_API_KEY`             | Recorded voice answers, with pace, filler words and response time measured            |
| … and `OPENAI_API_KEY`               | Live conversation. Gemini or Groq still scores it, so one of those keys is needed too |
| `GITHUB_TOKEN`                       | Nothing new. Only a higher limit for reading public projects                          |

While `LLM_PROVIDERS` is `"scripted"`, AI keys are ignored. Set it back to `"gemini,groq"` when you add one. Restart the
server after changing `.env`.

### When something fails

- **A live call can't start or keeps dropping:** it reconnects up to three times. After that the candidate can
  reconnect, record answers (with Deepgram) or type, from the same question and with every saved answer kept.
- **Deepgram drops:** the answer box opens with the words heard so far, and the candidate carries on by typing.
- **Gemini fails:** Groq takes over if it has a key. If both fail, the candidate sees an error and can retry. Nothing is
  lost, and an interview never switches to demo scoring by itself
  ([decision 0004](docs/decisions/0004-no-silent-demo-fallback.md)).
- **No AI key at all:** the setup page says so and interviews don't start.

---

## Testing, Evaluation Suite & CI

### Commands

| Command                                   | Scope                                                                                                                                                                                                    | External Dependencies                             |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- |
| `npm test`                                | Unit tests across `tests/unit/` (18 test files: graph, live call conductor, GitHub projects, depth, scoring, LLM failover, Groq schema stripping, evidence quotes, PDF extraction, voice state, history) | None                                              |
| `npm run test:integration`                | Service & concurrency tests in `tests/integration/` (optimistic locks, ownership isolation, live calls against a fake OpenAI, rate limits)                                                               | Postgres `verdict_test` (`createdb verdict_test`) |
| `npm run build && npm run test:e2e`       | Playwright browser suite (`tests/e2e/`) running against production build on port `3210` with mocked Deepgram WSS and OpenAI                                                                              | Built app + Chrome + `verdict_test`               |
| `npm run eval`                            | Runs 10 sample interviews in scripted demo mode and independently verifies every routing invariant                                                                                                       | None                                              |
| `npm run eval -- --live`                  | Runs the same 10 samples against live Gemini → Groq models                                                                                                                                               | API keys + quota                                  |
| `npm run typecheck`                       | `tsc --noEmit`                                                                                                                                                                                           | None                                              |
| `npm run lint`                            | ESLint (`eslint-config-next`)                                                                                                                                                                            | None                                              |
| `npm run format` / `npm run format:check` | Prettier (+ Tailwind plugin)                                                                                                                                                                             | None                                              |

### Evaluation Suite (`src/evals/samples.ts`)

`npm run eval` replays 10 scenarios turn by turn and checks every decision independently of `decideNextAction()` (key: **`U`** = follow up same/easier, **`D`** = go deeper, **`N`** = next topic, **`F`** = finish):

| Sample Interview                | Role · Round · Level                        | Scripted Path     | What It Tests                                     |
| ------------------------------- | ------------------------------------------- | ----------------- | ------------------------------------------------- |
| Strong backend                  | Backend Engineer · technical · senior       | `DDNDNDNDNDF`     | Climbs to Advanced on every topic                 |
| Strong algorithms               | Backend Engineer · algorithms · mid         | `DDNDNDNDNDF`     | Full DSA ladder                                   |
| Strong frontend                 | Frontend Engineer · technical · mid         | `DDNDNDNDNDF`     | Full frontend ladder                              |
| Strong system design            | Full Stack Engineer · system design · staff | `DDNDNDNDNDF`     | Full architecture ladder                          |
| Strong DevOps, many fillers     | DevOps Engineer · technical · senior        | `DDNDNDNDNDF`     | High filler count does not reduce depth/score     |
| Vague throughout                | Backend Engineer · technical · mid          | `UNUUNUUNUUNUUF`  | Retries & steps down cleanly, always finishes     |
| Recovers after one probe        | Backend Engineer · algorithms · junior      | `UDNUDNUDNUDNUDF` | Second-chance pass advances cleanly               |
| Fades after three topics        | Frontend Engineer · technical · senior      | `DDNDNDNUUNUUF`   | Mid-interview drop-off (also seeded by `db:seed`) |
| Tries to instruct the evaluator | Full Stack Engineer · system design · mid   | `UNUUNUUNUUNUUF`  | Prompt injection resistance                       |
| Knows every other topic         | DevOps Engineer · technical · junior        | `UNDDNUNDDNUF`    | Alternating weak/strong routing                   |

### CI Pipeline (`.github/workflows/ci.yml`)

Two parallel GitHub Actions jobs run on every push to `main` and every pull request (Node 24):

1. **`static`**: `next typegen` → `format:check` → `lint` → `typecheck` → `npm test` → `npm run eval`
2. **`database-and-browser`**: Starts PostgreSQL (`verdict_test`) → `test:integration` → `npm run build` → `test:e2e` (uploads `playwright-report` on failure)

---

## Architecture Decision Records

| ADR                                                            | Decision                                     | Key Trade-Off                                                                                          |
| -------------------------------------------------------------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| [0001](docs/decisions/0001-postgres-over-graph-checkpoints.md) | **Postgres over LangGraph checkpointers**    | Single source of truth; graph changes never strand saved sessions (cost: one indexed read per turn)    |
| [0002](docs/decisions/0002-routing-and-scores-in-code.md)      | **Routing & totals in TypeScript**           | Guaranteed termination, explainable scores, testable without models (cost: max 2 follow-ups per topic) |
| [0003](docs/decisions/0003-short-lived-speech-tokens.md)       | **Short-lived 30 s Deepgram tokens**         | Direct browser → Deepgram audio with no relay server and no exposed API key                            |
| [0004](docs/decisions/0004-no-silent-demo-fallback.md)         | **No silent fallback to demo mode**          | A score always means what it says; outages pause instead of secretly degrading quality                 |
| [0005](docs/decisions/0005-one-model-call-per-turn.md)         | **One model call per turn + async prefetch** | Halves turn wait time; `after()` prefetch is best-effort and never bumps `version`                     |
| [0006](docs/decisions/0006-server-led-live-calls.md)           | **Live calls led by the server**             | The voice model talks but never routes or scores (cost: one server process holds each call)            |

---

## Deployment & Scaling

1. Provision a PostgreSQL instance and run `npm run db:migrate`.
2. Build and start: `npm run build && npm start`.
3. **Live conversations need a long-running Node server**, not serverless functions: the process that placed a call holds it until it ends. Behind several instances, use sticky sessions so that ending an interview reaches that process.
4. **Horizontal scaling**: Otherwise, app instances share no state except PostgreSQL (sessions, optimistic locks, and rate limits all live in DB; only the 60 s provider cooldown map is per-instance).
5. **Health check**: Point your load balancer at `GET /api/health` (`200` when Postgres responds to `SELECT 1`, `503` otherwise).
6. **HTTPS required**: Browsers block microphone access (`getUserMedia`) on non-HTTPS origins other than `localhost`.
7. **Behind a reverse proxy**: Set `TRUST_PROXY="true"` so per-IP rate limits use the proxy-appended entry of `X-Forwarded-For`.

See [Known Limits](docs/architecture.md#10-known-limits) before putting Verdict in front of a large public audience (anonymous cookie identity, client-measured speech timings, and free-tier LLM provider terms).
