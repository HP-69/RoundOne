# 4. Never fall back to demo scoring silently

**Context.** The scripted interviewer works without a model, so it could take over when providers fail.

**Decision.** It runs only when `LLM_PROVIDERS=scripted`, and its reports say so. If every provider fails, the
candidate sees an error and can retry.

**Consequences.** A score always means what it says. An outage pauses interviews instead of degrading them.
