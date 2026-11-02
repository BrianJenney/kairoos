-- CreateEnum
CREATE TYPE "CallerRole" AS ENUM ('CALLER', 'ADMIN');

-- CreateTable
CREATE TABLE "Caller" (
    "id" TEXT NOT NULL,
    "clerkUserId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "role" "CallerRole" NOT NULL DEFAULT 'CALLER',
    "dialTargetMinimum" INTEGER NOT NULL DEFAULT 0,
    "dialTargetGoal" INTEGER NOT NULL DEFAULT 0,
    "payoutStructureId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Caller_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PayoutStructure" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "baseRate" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ratePerSet" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "ratePerLead" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PayoutStructure_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EodSubmission" (
    "id" TEXT NOT NULL,
    "callerId" TEXT NOT NULL,
    "reportDate" TIMESTAMP(3) NOT NULL,
    "dials" INTEGER NOT NULL,
    "pickups" INTEGER NOT NULL,
    "sets" INTEGER NOT NULL,
    "leads" INTEGER NOT NULL,
    "tallyResponseId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EodSubmission_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Caller_clerkUserId_key" ON "Caller"("clerkUserId");

-- CreateIndex
CREATE UNIQUE INDEX "Caller_email_key" ON "Caller"("email");

-- CreateIndex
CREATE UNIQUE INDEX "EodSubmission_tallyResponseId_key" ON "EodSubmission"("tallyResponseId");

-- CreateIndex
CREATE INDEX "EodSubmission_callerId_reportDate_idx" ON "EodSubmission"("callerId", "reportDate");

-- AddForeignKey
ALTER TABLE "Caller" ADD CONSTRAINT "Caller_payoutStructureId_fkey" FOREIGN KEY ("payoutStructureId") REFERENCES "PayoutStructure"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EodSubmission" ADD CONSTRAINT "EodSubmission_callerId_fkey" FOREIGN KEY ("callerId") REFERENCES "Caller"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
