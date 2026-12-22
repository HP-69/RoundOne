# Verdict

A mock interviewer for the job you are applying for. Paste the posting and your resume. Verdict works out what the
job needs, interviews you on it out loud, follows up when an answer is thin, and shows how you measure up to each
requirement, quoting what you said.

- **Questions come from the job.** Every topic tests a requirement taken from the posting, must-haves first.
- **Starts gently, then finds your depth.** An introduction, then basics, then harder questions for as long as you do
  well. Ask for a question to be reworded without losing marks.
- **Four rounds:** technical, system design, algorithms and behavioural, at four levels.
- **Voice or typing,** with live transcription, speaking pace, filler words and response time.
- **Evidence for every score,** how deep your knowledge goes on each skill, coaching, and what a stronger answer would cover.
- **Targeted practice** on your weakest requirements, with new questions and a score trend.
- **Runs on free tiers:** Gemini Flash-Lite, with Groq as automatic backup.

## Setup

Needs Node 22.18+ (or 24+) and PostgreSQL (`brew install postgresql && brew services start postgresql`).

```sh
npm install
cp .env.example .env     # set your database username and API keys
createdb verdict
npm run db:migrate
npm run db:seed          # optional: adds a sample report
npm run dev
```

| Variable                            | Needed for                                                                                 |
| ----------------------------------- | ------------------------------------------------------------------------------------------ |
| `DATABASE_URL`                      | Everything                                                                                 |
| `GEMINI_API_KEY` and `GROQ_API_KEY` | Role analysis, questions and scoring. One is enough; with both, each covers for the other. |
| `DEEPGRAM_API_KEY`                  | Voice answers. The key needs Member permission or higher.                                  |
| `LLM_PROVIDERS="scripted"`          | Trying the app with no AI key: keyword scoring, labelled as demo mode                      |

`.env.example` lists the rest.

## Development

| Command                                               | What it does                                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------- |
| `npm test`                                            | Unit tests: no network, no database                                 |
| `npm run test:integration`                            | Service tests on a separate database (`createdb verdict_test`)      |
| `npm run build && npm run test:e2e`                   | Browser tests on the production build, using your installed Chrome  |
| `npm run eval`                                        | Ten sample interviews in demo mode; add `-- --live` for real models |
| `npm run typecheck`, `npm run lint`, `npm run format` | Static checks                                                       |

[docs/architecture.md](docs/architecture.md) explains how it fits together, the security model and known limits.
[docs/decisions](docs/decisions) records why.

## Deploying

Run `npm run db:migrate`, then `npm run build` and `npm start`. Instances share no state except Postgres, so you can
run several. Point the load balancer at `/api/health`, serve over HTTPS (browsers require it for the microphone), and
set `TRUST_PROXY=true` if your proxy appends to `X-Forwarded-For`.

Visitors are told apart by an anonymous cookie, not an account. Add sign-in if interviews should follow people across
devices or if the site should not be open to everyone.
