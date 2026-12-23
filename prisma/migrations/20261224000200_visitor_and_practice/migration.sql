-- visitorId is NULL for sample interviews, which anyone may read.
ALTER TABLE "InterviewSession" ADD COLUMN "visitorId" TEXT, ADD COLUMN "practiceOfId" TEXT;
ALTER TABLE "InterviewSession" ADD CONSTRAINT "InterviewSession_practiceOfId_fkey"
  FOREIGN KEY ("practiceOfId") REFERENCES "InterviewSession"("id") ON DELETE SET NULL ON UPDATE CASCADE;
DROP INDEX "InterviewSession_createdAt_idx";
CREATE INDEX "InterviewSession_visitorId_createdAt_idx" ON "InterviewSession"("visitorId", "createdAt");

-- Interviews from before ownership existed must not become public samples.
UPDATE "InterviewSession" SET "visitorId" = 'before-ownership';
