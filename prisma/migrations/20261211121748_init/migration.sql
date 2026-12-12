-- CreateEnum
CREATE TYPE "CompanyType" AS ENUM ('PRIVATE', 'OPC', 'PUBLIC_UNLISTED', 'LISTED', 'SECTION_8', 'PRODUCER', 'LLP');

-- CreateEnum
CREATE TYPE "CompanyStatus" AS ENUM ('DRAFT', 'ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "PersonRole" AS ENUM ('DIRECTOR', 'KMP', 'AUDITOR', 'TAX_AUDITOR', 'ACCOUNTANT', 'CFO', 'RTA', 'SHAREHOLDER', 'HR');

-- CreateEnum
CREATE TYPE "Frequency" AS ENUM ('ANNUAL', 'HALF_YEARLY', 'QUARTERLY', 'MONTHLY', 'EVERY_3_YEARS', 'EVENT', 'EXPIRY');

-- CreateEnum
CREATE TYPE "DueBasis" AS ENUM ('FY_END', 'AGM', 'PERIOD_END', 'FIXED', 'EVENT', 'EXPIRY');

-- CreateEnum
CREATE TYPE "PerSubject" AS ENUM ('NONE', 'DIRECTOR', 'GSTIN', 'LICENCE', 'DSC');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('NOT_STARTED', 'IN_PROGRESS', 'WAITING_ON_CLIENT', 'READY_TO_FILE', 'FILED', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "DocsStatus" AS ENUM ('NOT_RECEIVED', 'PARTIAL', 'COMPLETE');

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('ADMIN', 'STAFF');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'STAFF',
    "passwordHash" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Company" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "shortName" TEXT,
    "cinOrLlpin" TEXT,
    "type" "CompanyType" NOT NULL,
    "flags" TEXT[],
    "status" "CompanyStatus" NOT NULL DEFAULT 'DRAFT',
    "incorporationDate" DATE,
    "roc" TEXT,
    "registeredOffice" TEXT,
    "nicCode" TEXT,
    "states" TEXT,
    "paidUpCapital" DECIMAL(18,2),
    "turnoverLastFy" DECIMAL(18,2),
    "borrowings" DECIMAL(18,2),
    "netWorth" DECIMAL(18,2),
    "employeeCount" INTEGER,
    "gstins" TEXT[],
    "lastAgmDate" DATE,
    "nextAgmDate" DATE,
    "driveFolderUrl" TEXT,
    "clientContactName" TEXT,
    "clientContactEmail" TEXT,
    "loginsHeldBy" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "Company_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Person" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "role" "PersonRole" NOT NULL,
    "name" TEXT NOT NULL,
    "firm" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "provides" TEXT,
    "din" TEXT,
    "designation" TEXT,
    "appointedOn" DATE,
    "ceasedOn" DATE,
    "dscHolder" BOOLEAN NOT NULL DEFAULT false,
    "dscExpiry" DATE,
    "kycLastDone" DATE,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "Person_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Licence" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "number" TEXT,
    "authority" TEXT,
    "state" TEXT,
    "issuedOn" DATE,
    "expiryDate" DATE,
    "renewalLeadDays" INTEGER,
    "fileUrl" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "Licence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Rule" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "form" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "appliesToTypes" "CompanyType"[],
    "requiresFlags" TEXT[],
    "excludesFlags" TEXT[],
    "condition" TEXT,
    "frequency" "Frequency" NOT NULL,
    "dueBasis" "DueBasis" NOT NULL,
    "dueOffsetDays" INTEGER NOT NULL DEFAULT 0,
    "fixedDates" TEXT,
    "internalLeadDays" INTEGER NOT NULL DEFAULT 10,
    "perSubject" "PerSubject" NOT NULL DEFAULT 'NONE',
    "anchorYear" INTEGER,
    "eventType" TEXT,
    "inputsNeeded" TEXT,
    "inputOwner" TEXT,
    "ownerRole" "PersonRole",
    "signer" TEXT,
    "driveSubfolder" TEXT,
    "penaltyText" TEXT,
    "lawReference" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "activeFrom" DATE,
    "activeTo" DATE,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "Rule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Task" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "ruleId" TEXT NOT NULL,
    "fy" INTEGER NOT NULL,
    "periodLabel" TEXT NOT NULL,
    "periodStart" DATE,
    "periodEnd" DATE,
    "dueDate" DATE NOT NULL,
    "internalDueDate" DATE NOT NULL,
    "status" "TaskStatus" NOT NULL DEFAULT 'NOT_STARTED',
    "docsStatus" "DocsStatus" NOT NULL DEFAULT 'NOT_RECEIVED',
    "autoNa" BOOLEAN NOT NULL DEFAULT false,
    "waitingOn" TEXT,
    "owner" TEXT,
    "docsFolderUrl" TEXT,
    "lastReminderOn" DATE,
    "notes" TEXT,
    "subjectKey" TEXT NOT NULL DEFAULT '',
    "personId" TEXT,
    "licenceId" TEXT,
    "eventId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "Task_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Document" (
    "id" TEXT NOT NULL,
    "taskId" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "driveUrl" TEXT,
    "receivedOn" DATE NOT NULL,
    "receivedFrom" TEXT,
    "verifiedBy" TEXT,
    "verifiedOn" DATE,
    "rejectedNote" TEXT,
    "createdBy" TEXT NOT NULL,

    CONSTRAINT "Document_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Filing" (
    "taskId" TEXT NOT NULL,
    "srnOrAck" TEXT NOT NULL,
    "filedOn" DATE NOT NULL,
    "feesPaid" DECIMAL(14,2),
    "lateFee" DECIMAL(14,2),
    "challanUrl" TEXT,
    "ackUrl" TEXT,
    "filedBy" TEXT NOT NULL,

    CONSTRAINT "Filing_pkey" PRIMARY KEY ("taskId")
);

-- CreateTable
CREATE TABLE "Event" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "eventDate" DATE NOT NULL,
    "reportedOn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "details" TEXT,
    "reportedBy" TEXT NOT NULL,

    CONSTRAINT "Event_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Log" (
    "id" TEXT NOT NULL,
    "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "companyId" TEXT,
    "taskId" TEXT,
    "action" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'APP',
    "recipient" TEXT,
    "messageText" TEXT,
    "changes" JSONB,
    "by" TEXT NOT NULL,

    CONSTRAINT "Log_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Setting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedBy" TEXT NOT NULL,

    CONSTRAINT "Setting_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "Company_code_key" ON "Company"("code");

-- CreateIndex
CREATE INDEX "Person_companyId_idx" ON "Person"("companyId");

-- CreateIndex
CREATE INDEX "Licence_companyId_idx" ON "Licence"("companyId");

-- CreateIndex
CREATE UNIQUE INDEX "Rule_code_key" ON "Rule"("code");

-- CreateIndex
CREATE UNIQUE INDEX "Task_code_key" ON "Task"("code");

-- CreateIndex
CREATE INDEX "Task_companyId_status_idx" ON "Task"("companyId", "status");

-- CreateIndex
CREATE INDEX "Task_dueDate_idx" ON "Task"("dueDate");

-- CreateIndex
CREATE INDEX "Document_taskId_idx" ON "Document"("taskId");

-- CreateIndex
CREATE INDEX "Event_companyId_idx" ON "Event"("companyId");

-- CreateIndex
CREATE INDEX "Log_companyId_at_idx" ON "Log"("companyId", "at");

-- CreateIndex
CREATE INDEX "Log_taskId_idx" ON "Log"("taskId");

-- CreateIndex
CREATE INDEX "Log_at_idx" ON "Log"("at");

-- AddForeignKey
ALTER TABLE "Person" ADD CONSTRAINT "Person_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_ruleId_fkey" FOREIGN KEY ("ruleId") REFERENCES "Rule"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_personId_fkey" FOREIGN KEY ("personId") REFERENCES "Person"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_licenceId_fkey" FOREIGN KEY ("licenceId") REFERENCES "Licence"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Task" ADD CONSTRAINT "Task_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "Event"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Document" ADD CONSTRAINT "Document_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Filing" ADD CONSTRAINT "Filing_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Event" ADD CONSTRAINT "Event_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Log" ADD CONSTRAINT "Log_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Log" ADD CONSTRAINT "Log_taskId_fkey" FOREIGN KEY ("taskId") REFERENCES "Task"("id") ON DELETE SET NULL ON UPDATE CASCADE;
