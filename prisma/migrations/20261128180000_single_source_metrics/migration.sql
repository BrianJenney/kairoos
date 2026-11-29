-- AlterEnum
ALTER TYPE "CallerRole" ADD VALUE 'CLOSER';

-- CreateEnum
CREATE TYPE "BookingOutcome" AS ENUM ('SHOWED', 'NO_SHOW', 'CLOSED', 'LOST');

-- AlterTable
ALTER TABLE "Caller" ADD COLUMN "rosterEmail" TEXT,
ADD COLUMN "rosterStatus" TEXT;

-- DropForeignKey
ALTER TABLE "EodSubmission" DROP CONSTRAINT "EodSubmission_callerId_fkey";

-- AlterTable
ALTER TABLE "EodSubmission" ADD COLUMN "offerKey" TEXT,
ADD COLUMN "callerKey" TEXT,
ADD COLUMN "submitterEmail" TEXT,
ADD COLUMN "submitterName" TEXT,
ADD COLUMN "reportedBookings" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "countsExcluded" BOOLEAN NOT NULL DEFAULT false,
ALTER COLUMN "callerId" DROP NOT NULL;

-- AddForeignKey
ALTER TABLE "EodSubmission" ADD CONSTRAINT "EodSubmission_callerId_fkey" FOREIGN KEY ("callerId") REFERENCES "Caller"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "EodSubmission_reportDate_offerKey_idx" ON "EodSubmission"("reportDate", "offerKey");

-- CreateTable
CREATE TABLE "ProcessedTallySubmission" (
    "submissionId" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "eventId" TEXT,
    "kind" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcessedTallySubmission_pkey" PRIMARY KEY ("submissionId")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProcessedTallySubmission_eventId_key" ON "ProcessedTallySubmission"("eventId");

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "tallySubmissionId" TEXT NOT NULL,
    "formId" TEXT NOT NULL,
    "setterId" TEXT,
    "setterEmail" TEXT,
    "setterName" TEXT,
    "callerKey" TEXT NOT NULL,
    "offerId" TEXT,
    "clientId" TEXT,
    "offerKey" TEXT NOT NULL,
    "prospectEmail" TEXT NOT NULL,
    "prospectName" TEXT,
    "appointmentText" TEXT,
    "closerEmail" TEXT,
    "closerName" TEXT,
    "outcome" "BookingOutcome",
    "outcomeLoggedAt" TIMESTAMP(3),
    "outcomeLoggedById" TEXT,
    "submittedAt" TIMESTAMP(3) NOT NULL,
    "reportDate" TIMESTAMP(3) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Booking_tallySubmissionId_key" ON "Booking"("tallySubmissionId");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_offerKey_prospectEmail_key" ON "Booking"("offerKey", "prospectEmail");

-- CreateIndex
CREATE INDEX "Booking_reportDate_offerKey_idx" ON "Booking"("reportDate", "offerKey");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_setterId_fkey" FOREIGN KEY ("setterId") REFERENCES "Caller"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_offerId_fkey" FOREIGN KEY ("offerId") REFERENCES "Offer"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_clientId_fkey" FOREIGN KEY ("clientId") REFERENCES "Client"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_outcomeLoggedById_fkey" FOREIGN KEY ("outcomeLoggedById") REFERENCES "Caller"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- CreateTable
CREATE TABLE "DailyPerformance" (
    "id" TEXT NOT NULL,
    "reportDate" TIMESTAMP(3) NOT NULL,
    "callerKey" TEXT NOT NULL,
    "callerId" TEXT,
    "callerName" TEXT NOT NULL,
    "offerKey" TEXT NOT NULL,
    "dials" INTEGER NOT NULL DEFAULT 0,
    "contacts" INTEGER NOT NULL DEFAULT 0,
    "bookings" INTEGER NOT NULL DEFAULT 0,
    "shows" INTEGER NOT NULL DEFAULT 0,
    "closes" INTEGER NOT NULL DEFAULT 0,
    "reportedBookings" INTEGER NOT NULL DEFAULT 0,
    "excluded" BOOLEAN NOT NULL DEFAULT false,
    "rebuiltAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DailyPerformance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "DailyPerformance_reportDate_callerKey_offerKey_excluded_key" ON "DailyPerformance"("reportDate", "callerKey", "offerKey", "excluded");

-- CreateIndex
CREATE INDEX "DailyPerformance_offerKey_reportDate_idx" ON "DailyPerformance"("offerKey", "reportDate");

-- CreateTable
CREATE TABLE "ReconciliationDay" (
    "reportDate" TIMESTAMP(3) NOT NULL,
    "rebuiltAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rowCount" INTEGER NOT NULL,

    CONSTRAINT "ReconciliationDay_pkey" PRIMARY KEY ("reportDate")
);
