# 1. Keep interview state in Postgres, not in a LangGraph checkpointer

**Context.** LangGraph can pause a graph and persist it with a checkpointer. The app also needs messages, scores and
reports in queryable tables.

**Decision.** Hydrate the graph from those tables on every request and do not use a checkpointer.

**Consequences.** There is one source of truth, and changing the graph never strands a saved interview. The cost is
reloading a session on each turn, which is one indexed query next to model calls that take seconds.
