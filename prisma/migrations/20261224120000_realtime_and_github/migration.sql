ALTER TABLE "InterviewSession"
  ADD COLUMN "transportMode" TEXT NOT NULL DEFAULT 'realtime',
  ADD COLUMN "githubUsername" TEXT,
  ADD COLUMN "candidateContext" JSONB,
  ADD COLUMN "realtimeCallId" TEXT,
  ADD COLUMN "startedAt" TIMESTAMP(3),
  ADD COLUMN "endedAt" TIMESTAMP(3);
ALTER TABLE "Message"
  ADD COLUMN "transcriptSource" TEXT,
  ADD COLUMN "topicIndex" INTEGER,
  ADD COLUMN "difficulty" INTEGER,
  ADD COLUMN "solidity" INTEGER;

-- Interviews from before live calls existed were spoken through Deepgram or typed, never "realtime".
UPDATE "Message" SET "transcriptSource" = CASE WHEN "durationMs" IS NULL THEN 'manual' ELSE 'deepgram' END
  WHERE "role" = 'CANDIDATE' AND NOT "skipped";
UPDATE "InterviewSession" s SET
  "transportMode" = CASE WHEN EXISTS (
    SELECT 1 FROM "Message" m WHERE m."sessionId" = s."id" AND m."durationMs" IS NOT NULL
  ) THEN 'deepgram_stt' ELSE 'text_demo' END,
  "startedAt" = "createdAt",
  "endedAt" = "completedAt";
