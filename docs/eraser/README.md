# Verdict — Eraser.io Diagrams

Editable architecture-as-code diagrams generated directly from the Verdict codebase (`src/`, `prisma/schema.prisma`, and `docs/decisions/`).

## Files

| File                                                       | Diagram Type                | What It Covers                                                                                                                                                                                           |
| ---------------------------------------------------------- | --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`../architecture.eraser`](../architecture.eraser)         | Architecture Diagram        | Full system topology: browser, `AudioWorklet`, `src/proxy.ts`, API routes, feature modules, LangGraph, LLM failover, OpenAI Realtime calls, Deepgram direct WSS, GitHub, and PostgreSQL                  |
| [`interview-workflow.eraser`](./interview-workflow.eraser) | Flowchart / Architecture    | End-to-end LangGraph `StateGraph`, role analysis, topic planning, intro phase, single-call `rubricEvaluator`, depth ladder, clarification loop, optimistic commit, `after()` prefetch, and practice loop |
| [`voice-sequence.eraser`](./voice-sequence.eraser)         | Sequence Diagram            | Real-time voice streaming via `/api/deepgram/token` (30s token grant), `pcm-worklet.js`, pre-open backlog buffer, Deepgram `nova-3` WebSocket, drain timeout, and telemetry submission                   |
| [`database-erd.eraser`](./database-erd.eraser)             | Entity Relationship Diagram | Complete Prisma 7 PostgreSQL schema (`InterviewSession`, `Message`, `TurnEvaluation`, `FinalReport`, `RateLimit`), self-referencing `practiceOf` relation, optimistic `version` lock, and enums          |

## How to Render in Eraser.io

1. Open [Eraser.io](https://app.eraser.io) and create a new file.
2. Add a **Diagram as Code** block on the canvas:
   - Choose **Architecture** for `architecture.eraser` and `interview-workflow.eraser`
   - Choose **Sequence** for `voice-sequence.eraser`
   - Choose **Entity Relationship** for `database-erd.eraser`
3. Copy and paste the contents of the `.eraser` file into the diagram editor.
4. Export to SVG/PNG if you want static snapshots embedded in slides, PRs, or wikis.

> **Keeping diagrams in sync:** Inline Mermaid equivalents live inside [`../../README.md`](../../README.md) and [`../architecture.md`](../architecture.md) so GitHub renders them natively without external tools. When changing the graph, schema, or routes, update the matching `.eraser` file alongside `docs/architecture.md`.
