-- Interviews now belong to a position. Existing rows are converted from their old `domain`.
ALTER TABLE "InterviewSession"
  ADD COLUMN "positionTitle" TEXT,
  ADD COLUMN "company" TEXT,
  ADD COLUMN "round" TEXT NOT NULL DEFAULT 'technical',
  ADD COLUMN "jobDescription" TEXT,
  ADD COLUMN "roleProfile" JSONB;

ALTER TABLE "TurnEvaluation" ADD COLUMN "skill" TEXT;

UPDATE "InterviewSession" SET
  "round" = CASE "domain" WHEN 'dsa' THEN 'algorithms' WHEN 'system_design' THEN 'system_design' ELSE 'technical' END,
  "positionTitle" = CASE "domain"
    WHEN 'frontend' THEN 'Frontend Engineer'
    WHEN 'devops' THEN 'DevOps Engineer'
    ELSE 'Backend Engineer' END;

UPDATE "InterviewSession" SET "domain" = 'backend' WHERE "domain" IN ('dsa', 'system_design');

-- Old topics had only a title and a focus. Each becomes its own must-have requirement.
UPDATE "InterviewSession" SET
  "roleProfile" = jsonb_build_object(
    'family', "domain",
    'summary', "positionTitle",
    'requirements', (
      SELECT jsonb_agg(jsonb_build_object('skill', left(t->>'title', 60), 'importance', 'must', 'jobQuote', '', 'resumeQuote', '') ORDER BY i)
      FROM jsonb_array_elements("topics") WITH ORDINALITY AS e(t, i)
    )
  ),
  "topics" = (
    SELECT jsonb_agg(t || jsonb_build_object('skill', left(t->>'title', 60), 'kind', 'scenario', 'reason', 'Planned before topics were tied to a position.') ORDER BY i)
    FROM jsonb_array_elements("topics") WITH ORDINALITY AS e(t, i)
  );

UPDATE "TurnEvaluation" SET "skill" = left("topic", 60);

ALTER TABLE "InterviewSession"
  ALTER COLUMN "positionTitle" SET NOT NULL,
  ALTER COLUMN "roleProfile" SET NOT NULL;
ALTER TABLE "TurnEvaluation" ALTER COLUMN "skill" SET NOT NULL;
