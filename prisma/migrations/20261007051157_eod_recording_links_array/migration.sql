/*
  Warnings:

  - You are about to drop the column `recordingLink` on the `EodSubmission` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "EodSubmission" DROP COLUMN "recordingLink",
ADD COLUMN     "recordingLinks" TEXT[] DEFAULT ARRAY[]::TEXT[];
