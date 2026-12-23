ALTER TABLE "Message" ADD COLUMN "skipped" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "TurnEvaluation"
  ADD COLUMN "strongerAnswer" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "evaluatedBy" TEXT NOT NULL DEFAULT '';
UPDATE "TurnEvaluation" e SET "evaluatedBy" = s."evaluator" FROM "InterviewSession" s WHERE s."id" = e."sessionId";
