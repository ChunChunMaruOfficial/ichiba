CREATE TABLE "ThreadPreference" (
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "threadId" TEXT NOT NULL REFERENCES "Thread"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "pinnedAt" TIMESTAMP(3),
  "title" TEXT,
  PRIMARY KEY ("userId", "threadId")
);
CREATE INDEX "ThreadPreference_threadId_idx" ON "ThreadPreference"("threadId");

CREATE TABLE "ChatBlock" (
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "otherId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  PRIMARY KEY ("userId", "otherId")
);
CREATE INDEX "ChatBlock_otherId_idx" ON "ChatBlock"("otherId");
