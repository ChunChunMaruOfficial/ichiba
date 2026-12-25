-- Brand application logo (a photo of the applicant, public media) and private documents (PDF/JPG/PNG, kept in the
-- private storage and served only to admins). Additive only: existing applications keep their data with no logo and
-- no documents.
ALTER TABLE "BrandApplication" ADD COLUMN "logoMediaId" TEXT;
ALTER TABLE "BrandApplication" ADD CONSTRAINT "BrandApplication_logoMediaId_fkey" FOREIGN KEY ("logoMediaId") REFERENCES "Photo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "BrandApplicationDocument" (
    "id" TEXT NOT NULL,
    "applicationId" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "originalName" TEXT NOT NULL,
    "mime" TEXT NOT NULL,
    "size" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BrandApplicationDocument_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "BrandApplicationDocument_storageKey_key" ON "BrandApplicationDocument"("storageKey");
CREATE INDEX "BrandApplicationDocument_applicationId_idx" ON "BrandApplicationDocument"("applicationId");
ALTER TABLE "BrandApplicationDocument" ADD CONSTRAINT "BrandApplicationDocument_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "BrandApplication"("id") ON DELETE CASCADE ON UPDATE CASCADE;
