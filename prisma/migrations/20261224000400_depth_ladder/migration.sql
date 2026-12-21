ALTER TYPE "NextAction" ADD VALUE 'go_deeper' AFTER 'follow_up';
-- Existing interviews had no introduction and asked everything at the applied level, which the defaults describe.
ALTER TABLE "InterviewSession"
  ADD COLUMN "difficulty" INTEGER NOT NULL DEFAULT 2,
  ADD COLUMN "clarifications" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "introduced" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "TurnEvaluation" ADD COLUMN "difficulty" INTEGER NOT NULL DEFAULT 2;
