-- DropForeignKey
ALTER TABLE "CodeSymbol" DROP CONSTRAINT "CodeSymbol_sourceFileId_fkey";

-- AlterTable
ALTER TABLE "CodeSymbol" ADD COLUMN "fingerprint" TEXT,
ADD COLUMN "sourceFilePath" TEXT,
ADD COLUMN "structuralSignature" TEXT,
ALTER COLUMN "sourceFileId" DROP NOT NULL;

-- Backfill historical source file paths
UPDATE "CodeSymbol" AS symbol
SET "sourceFilePath" = file."path"
FROM "SourceFile" AS file
WHERE symbol."sourceFileId" = file."id";

-- Enforce non-null source file path
ALTER TABLE "CodeSymbol"
ALTER COLUMN "sourceFilePath" SET NOT NULL;

-- CreateIndex
CREATE INDEX "CodeSymbol_analysisRunId_fingerprint_idx"
ON "CodeSymbol"("analysisRunId", "fingerprint");

CREATE INDEX "CodeSymbol_analysisRunId_structuralSignature_idx"
ON "CodeSymbol"("analysisRunId", "structuralSignature");

-- AddForeignKey
ALTER TABLE "CodeSymbol"
ADD CONSTRAINT "CodeSymbol_sourceFileId_fkey"
FOREIGN KEY ("sourceFileId") REFERENCES "SourceFile"("id")
ON DELETE SET NULL ON UPDATE CASCADE;