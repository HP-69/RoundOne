-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('IN_PROGRESS', 'COMPLETED');

-- CreateEnum
CREATE TYPE "MessageRole" AS ENUM ('AI', 'CANDIDATE');

-- CreateEnum
CREATE TYPE "NextAction" AS ENUM ('follow_up', 'next_topic', 'finish');

-- CreateEnum
CREATE TYPE "VerdictBand" AS ENUM ('Strong Hire', 'Hire', 'Lean No Hire', 'No Hire');

-- CreateTable
CREATE TABLE "InterviewSession" (
    "id" TEXT NOT NULL,
    "domain" TEXT NOT NULL,
    "level" TEXT NOT NULL,
    "resumeContext" TEXT,
    "evaluator" TEXT NOT NULL,
    "status" "SessionStatus" NOT NULL DEFAULT 'IN_PROGRESS',
    "topics" JSONB NOT NULL,
    "currentTopic" TEXT NOT NULL,
    "topicIndex" INTEGER NOT NULL DEFAULT 0,
    "followUpCount" INTEGER NOT NULL DEFAULT 0,
    "maxTopics" INTEGER NOT NULL DEFAULT 5,
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),

    CONSTRAINT "InterviewSession_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Message" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "role" "MessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "sequence" INTEGER NOT NULL,
    "durationMs" INTEGER,
    "wordCount" INTEGER NOT NULL DEFAULT 0,
    "fillerWordCount" INTEGER NOT NULL DEFAULT 0,
    "responseLatencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Message_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TurnEvaluation" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "depthScore" INTEGER NOT NULL,
    "accuracyScore" INTEGER NOT NULL,
    "clarityScore" INTEGER NOT NULL,
    "tradeoffsScore" INTEGER NOT NULL,
    "evidenceQuote" TEXT NOT NULL,
    "feedback" TEXT NOT NULL,
    "nextAction" "NextAction" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TurnEvaluation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FinalReport" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "overallScore" DOUBLE PRECISION NOT NULL,
    "verdictBand" "VerdictBand" NOT NULL,
    "strengths" JSONB NOT NULL,
    "weakAreas" JSONB NOT NULL,
    "nextSteps" JSONB NOT NULL,
    "avgWpm" DOUBLE PRECISION,
    "totalFillerWords" INTEGER NOT NULL,
    "avgResponseLatencyMs" INTEGER,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "FinalReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "InterviewSession_createdAt_idx" ON "InterviewSession"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Message_sessionId_sequence_key" ON "Message"("sessionId", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "TurnEvaluation_messageId_key" ON "TurnEvaluation"("messageId");

-- CreateIndex
CREATE INDEX "TurnEvaluation_sessionId_idx" ON "TurnEvaluation"("sessionId");

-- CreateIndex
CREATE UNIQUE INDEX "FinalReport_sessionId_key" ON "FinalReport"("sessionId");

-- AddForeignKey
ALTER TABLE "Message" ADD CONSTRAINT "Message_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "InterviewSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TurnEvaluation" ADD CONSTRAINT "TurnEvaluation_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "InterviewSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "TurnEvaluation" ADD CONSTRAINT "TurnEvaluation_messageId_fkey" FOREIGN KEY ("messageId") REFERENCES "Message"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FinalReport" ADD CONSTRAINT "FinalReport_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "InterviewSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;
