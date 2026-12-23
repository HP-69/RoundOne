# 3. Stream speech from the browser with short-lived tokens

**Context.** The Deepgram key must stay on the server, and Next.js route handlers cannot accept WebSocket upgrades.

**Decision.** The server exchanges its key for a 30-second token, and the browser connects to Deepgram with that.

**Consequences.** No separate relay server to run, and audio takes the shortest path. A visitor could use a token for
their own transcription while it lasts, so tokens need a running interview and are rate limited.
