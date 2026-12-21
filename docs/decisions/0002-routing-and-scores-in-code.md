# 2. Decide routing and totals in code

**Context.** A model could be asked whether to follow up, when to stop, and what the overall score is.

**Decision.** The model scores single answers and writes prose. Code chooses the next step, computes averages, and
lets the model move the verdict at most one band from the one the scores give.

**Consequences.** Interviews always end, results are explainable, and routing is testable without a model. The
interview cannot improvise beyond two follow-ups on a topic.
