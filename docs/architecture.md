# Architecture

## One interview, end to end

```mermaid
flowchart LR
  A[Title, posting, resume] --> B[roleAnalyst]
  B -->|role profile| C[contextLoader]
  C -->|topics tied to requirements| D[interviewerNode]
  D -->|question| E((Candidate))
  E -->|introduction| H[introductionListener]
  H --> D
  E -->|answer| F[rubricEvaluator]
  F -->|clarify, follow_up, go_deeper or next_topic| D
  F -->|finish| G[reportGenerator]
```

1. **roleAnalyst** turns the posting into a role profile: up to eight requirements, each marked must-have or
   nice-to-have, with the words in the posting and resume that support it. Quotes that are not really in the text are
   dropped. A listed job title with no posting or resume uses the built-in catalog and costs no model call.
2. **contextLoader** plans topics. Each one names the requirement it tests. Must-haves are covered first; a plan that
   breaks this goes back to the model once, and is then aligned in code.
3. **interviewerNode** first asks the candidate to introduce themselves. That reply is never scored; it only shapes
   later questions. After that it asks one question at a time, given the job, the requirement and the resume.
4. **rubricEvaluator** scores the answer and words the follow-up. Code, not the model, decides what happens next. A
   request to reword the question is answered, not scored, up to twice per question.
5. **reportGenerator** averages the scores in code and asks the model for the written analysis.

## Finding the depth of someone's knowledge

Each topic is a ladder: foundations, applied, advanced (`features/interview/domain/depth.ts`). The interview opens with
a foundations question. Later topics open at applied, except for juniors. With at most two follow-ups per topic:

| Answer (lower of depth and accuracy) | Next                                                                                |
| ------------------------------------ | ----------------------------------------------------------------------------------- |
| 3 or more                            | One rung up, unless that was already asked or this is the top; then leave the topic |
| 2                                    | A second chance on the same rung, then one rung down                                |
| 1                                    | One rung down, or a second chance if there is no unasked rung below                 |
| Skipped                              | Leave the topic                                                                     |

The report shows the highest rung answered well for each requirement. A question beyond what the level expects (junior
foundations, mid applied, senior and staff advanced) can raise a score but never lower it, because only people who are
doing well are asked one.

The report scores each requirement from the answers that tested it. "Practise again" starts a new interview for the
same job with the weakest requirements first, and passes in the earlier questions so they are not repeated.

## Layers

| Layer            | Knows about                                      | Must not                            |
| ---------------- | ------------------------------------------------ | ----------------------------------- |
| `src/app`        | Routes and pages                                 | Contain business rules              |
| `src/features/*` | One product area each                            | Be imported by `server` or `shared` |
| `src/server`     | Config, database, HTTP, model providers, logging | Know what an interview is           |
| `src/shared`     | Reusable UI and helpers                          | Import from `features`              |

`features/interview/llm/port.ts` is the line between the interview and any model. Prompts live on the feature side,
in `aiInterviewer.ts`. Providers live on the infrastructure side, in `src/server/llm`, and know nothing about prompts.

## State

Postgres holds everything. A request loads the session, runs the graph until it needs the candidate, and saves in one
transaction, so any instance can serve any request. `InterviewSession.version` rejects the slower of two simultaneous
submits. If a model fails, nothing is saved and the same answer can be sent again.

## Waiting time

A turn waits for one model call at most, except the last, which also writes the report. The evaluator words the
follow-up itself, and the next topic's question is prepared after the response is sent, while the candidate is
answering. The introduction needs no model. If preparing fails or comes too late, the question is generated in the turn,
which then takes two calls. See [decision 5](decisions/0005-one-model-call-per-turn.md). Calls made while someone waits
are given 12 seconds before the next provider is tried.

## Models

`createGenerator` tries providers in the order of `LLM_PROVIDERS`. Bad output earns one retry with the reason
attached. Anything else moves on to the next provider, and a rate-limited one is left alone for a minute. That
cooldown is kept per instance; losing it costs one extra failed call. Each answer records the model that scored it.

## Voice

```mermaid
sequenceDiagram
  Browser->>Server: POST /api/deepgram/token
  Server->>Deepgram: grant (API key)
  Deepgram-->>Server: 30-second token
  Server-->>Browser: token
  Browser->>Deepgram: WebSocket, 100 ms PCM chunks
  Deepgram-->>Browser: interim and final words with timestamps
  Browser->>Server: POST /api/interview/turn (text, timings)
```

Audio goes straight from the browser to Deepgram and is never stored by Verdict. Chunks recorded before the socket
opens are queued, so the first words are not lost.

## Security

- Interviews belong to an anonymous id in an httpOnly cookie. Anyone else gets a 404.
- Postings, resumes and answers are wrapped in tags that the prompts mark as untrusted. A successful injection could
  still only change scores and wording: the output schema and routing are fixed in code.
- The content security policy allows only scripts carrying the request's nonce.
- Logs carry ids, timings and token counts, never what a candidate wrote or said.

## Known limits

- The visitor cookie is not an account. Interviews do not follow someone to another device.
- Per-visitor rate limits reset with the cookie. Behind a proxy, set `TRUST_PROXY=true` to add limits per address.
- Speech timings are measured in the browser, so a visitor could falsify their own.
- Free model tiers have small quotas, and providers may use free-tier input to improve their products.
