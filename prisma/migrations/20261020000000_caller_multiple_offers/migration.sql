-- CreateTable
CREATE TABLE "CallerOffer" (
    "callerId" TEXT NOT NULL,
    "offerId" TEXT NOT NULL,

    CONSTRAINT "CallerOffer_pkey" PRIMARY KEY ("callerId","offerId")
);

-- AddForeignKey
ALTER TABLE "CallerOffer" ADD CONSTRAINT "CallerOffer_callerId_fkey" FOREIGN KEY ("callerId") REFERENCES "Caller"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CallerOffer" ADD CONSTRAINT "CallerOffer_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Backfill from the old single-offer column
INSERT INTO "CallerOffer" ("callerId", "offerId") SELECT "id", "offerId" FROM "Caller" WHERE "offerId" IS NOT NULL;

-- One report per caller per day per offer
DROP INDEX "EodSubmission_callerId_reportDate_key";
CREATE UNIQUE INDEX "EodSubmission_callerId_reportDate_offerId_key" ON "EodSubmission"("callerId", "reportDate", "offerId");
