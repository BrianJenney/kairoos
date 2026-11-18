-- Additive only. Existing end-of-day rows stay valid; new columns are nullable.
ALTER TABLE "EodSubmission" ADD COLUMN "observations" TEXT;
ALTER TABLE "EodSubmission" ADD COLUMN "problems" TEXT;
ALTER TABLE "EodSubmission" ADD COLUMN "wins" TEXT;
ALTER TABLE "EodSubmission" ADD COLUMN "objections" TEXT;

-- Speeds up the per-client dashboard date windows. Safe to drop later.
CREATE INDEX "EodSubmission_clientId_reportDate_idx" ON "EodSubmission"("clientId", "reportDate");
