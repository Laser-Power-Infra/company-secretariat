-- CreateEnum
CREATE TYPE "MailPriority" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "MailStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE', 'INFO_ONLY', 'NOT_RELEVANT', 'DUPLICATE');

-- AlterTable
ALTER TABLE "Log" ADD COLUMN     "mailId" TEXT;

-- CreateTable
CREATE TABLE "MailMatter" (
    "id" TEXT NOT NULL,
    "messageId" TEXT NOT NULL,
    "mailbox" TEXT NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "fromText" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "priority" "MailPriority" NOT NULL,
    "actionRequired" TEXT NOT NULL,
    "dueDate" DATE,
    "summary" TEXT NOT NULL,
    "gmailLink" TEXT NOT NULL,
    "companyRaw" TEXT NOT NULL,
    "companyId" TEXT,
    "status" "MailStatus" NOT NULL DEFAULT 'PENDING',
    "taskId" TEXT,
    "duplicateOfId" TEXT,
    "note" TEXT,
    "doneAt" TIMESTAMP(3),
    "doneBy" TEXT,
    "source" TEXT NOT NULL DEFAULT 'n8n',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "MailMatter_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CompanyAlias" (
    "id" TEXT NOT NULL,
    "alias" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "CompanyAlias_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "MailMatter_messageId_key" ON "MailMatter"("messageId");

-- CreateIndex
CREATE INDEX "MailMatter_companyId_status_idx" ON "MailMatter"("companyId", "status");

-- CreateIndex
CREATE INDEX "MailMatter_status_dueDate_idx" ON "MailMatter"("status", "dueDate");

-- CreateIndex
CREATE INDEX "MailMatter_mailbox_receivedAt_idx" ON "MailMatter"("mailbox", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CompanyAlias_alias_key" ON "CompanyAlias"("alias");

-- CreateIndex
CREATE INDEX "Log_mailId_idx" ON "Log"("mailId");

-- AddForeignKey
ALTER TABLE "Log" ADD CONSTRAINT "Log_mailId_fkey" FOREIGN KEY ("mailId") REFERENCES "MailMatter"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailMatter" ADD CONSTRAINT "MailMatter_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MailMatter" ADD CONSTRAINT "MailMatter_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CompanyAlias" ADD CONSTRAINT "CompanyAlias_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

