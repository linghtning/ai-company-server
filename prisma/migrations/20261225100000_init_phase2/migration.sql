-- CreateEnum
CREATE TYPE "SessionStatus" AS ENUM ('ACTIVE', 'HANDED_OFF', 'EXTRACTED');

-- CreateEnum
CREATE TYPE "MessageRole" AS ENUM ('CUSTOMER', 'ASSISTANT');

-- CreateEnum
CREATE TYPE "IntentLevel" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "FollowUpStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE', 'SKIPPED');

-- CreateTable
CREATE TABLE "chat_sessions" (
    "id" TEXT NOT NULL,
    "openid" TEXT NOT NULL,
    "difyConversationId" TEXT,
    "status" "SessionStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastActiveAt" TIMESTAMP(3) NOT NULL,
    "handedOffAt" TIMESTAMP(3),
    "extractedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "chat_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chat_messages" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "role" "MessageRole" NOT NULL,
    "content" TEXT NOT NULL,
    "wechatMsgId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chat_messages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "demand_tickets" (
    "id" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "openid" TEXT NOT NULL,
    "intentLevel" "IntentLevel" NOT NULL,
    "demandSummary" TEXT NOT NULL,
    "contactInfo" TEXT,
    "suggestedAction" TEXT NOT NULL,
    "followUpStatus" "FollowUpStatus" NOT NULL DEFAULT 'PENDING',
    "triggerReason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "demand_tickets_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "chat_sessions_openid_status_idx" ON "chat_sessions"("openid", "status");

-- CreateIndex
CREATE INDEX "chat_sessions_status_lastActiveAt_idx" ON "chat_sessions"("status", "lastActiveAt");

-- CreateIndex
CREATE INDEX "chat_messages_sessionId_createdAt_idx" ON "chat_messages"("sessionId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "demand_tickets_sessionId_key" ON "demand_tickets"("sessionId");

-- CreateIndex
CREATE INDEX "demand_tickets_intentLevel_followUpStatus_idx" ON "demand_tickets"("intentLevel", "followUpStatus");

-- AddForeignKey
ALTER TABLE "chat_messages" ADD CONSTRAINT "chat_messages_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "chat_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "demand_tickets" ADD CONSTRAINT "demand_tickets_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "chat_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
