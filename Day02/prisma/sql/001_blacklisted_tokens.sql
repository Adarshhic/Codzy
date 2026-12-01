-- Logged-out JWT hashes (replaces the old Redis blacklist).
CREATE TABLE IF NOT EXISTS "blacklisted_tokens" (
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "blacklisted_tokens_pkey" PRIMARY KEY ("tokenHash")
);
CREATE INDEX IF NOT EXISTS "blacklisted_tokens_expiresAt_idx" ON "blacklisted_tokens"("expiresAt");
