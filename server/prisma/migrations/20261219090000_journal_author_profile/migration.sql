-- The author card of the journal («Автор» step in /journal/write): the type the Article JSON-LD must use,
-- the display name (required before submitting), a job line under the name, and up to 5 sameAs profile
-- links on whitelisted social hosts.
ALTER TABLE "User" ADD COLUMN "authorType" TEXT NOT NULL DEFAULT 'PERSON';
ALTER TABLE "User" ADD COLUMN "authorName" TEXT;
ALTER TABLE "User" ADD COLUMN "jobTitle" TEXT;
ALTER TABLE "User" ADD COLUMN "sameAs" TEXT[];
