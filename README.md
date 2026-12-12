# Verdict

Practise technical interviews out loud. Verdict asks about five topics, follows up when an answer is thin, and
produces a scored report that quotes what you actually said.

## Setup

Needs Node 22.12+ and a local PostgreSQL (`brew install postgresql && brew services start postgresql`).

```sh
npm install
cp .env.example .env     # then set your username and keys
createdb verdict
npm run db:migrate
npm run dev
```

| Variable | Needed for |
| --- | --- |
| `DATABASE_URL` | Everything |
| `GEMINI_API_KEY` | Questions, scoring and reports |
| `DEEPGRAM_API_KEY` | Voice answers. Without it, interviews use text. The key needs Member permission or higher. |
| `LLM_PROVIDER="scripted"` | Trying the app with no Gemini key: fixed questions, keyword scoring, labelled as demo mode |

## How it works

```
contextLoader -> interviewerNode -> (wait for answer) -> rubricEvaluator
                       ^                                      |
                       |-- follow_up: depth < 3, under 2 follow-ups
                       |-- next_topic: topics remain          |
                                                    finish -> reportGenerator
```

Gemini writes questions, scores answers and summarises. Everything countable is computed in TypeScript: routing,
averages, pace, filler words and response time.

## Checks

```sh
npm run typecheck && npm run lint && npm test && npm run build
```

There is no sign-in: anyone who can reach the server can open any interview and spend your API credit. Run it
locally, or put authentication in front before deploying it.
