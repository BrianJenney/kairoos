-- DropIndex
DROP INDEX "EodSubmission_callerId_reportDate_idx";

-- CreateIndex
CREATE UNIQUE INDEX "EodSubmission_callerId_reportDate_key" ON "EodSubmission"("callerId", "reportDate");
