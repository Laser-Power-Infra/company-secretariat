-- CreateTable
CREATE TABLE "Paper" (
    "id" TEXT NOT NULL,
    "companyId" TEXT,
    "companyRaw" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "location" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "fileUrl" TEXT,
    "mailUrl" TEXT,
    "changedOn" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Paper_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Paper_companyId_kind_idx" ON "Paper"("companyId", "kind");

-- CreateIndex
CREATE INDEX "Paper_changedOn_idx" ON "Paper"("changedOn");

-- CreateIndex
CREATE UNIQUE INDEX "Paper_source_location_fileName_key" ON "Paper"("source", "location", "fileName");

-- AddForeignKey
ALTER TABLE "Paper" ADD CONSTRAINT "Paper_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE SET NULL ON UPDATE CASCADE;
