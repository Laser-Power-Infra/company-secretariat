-- Which companies a user may see. The accounts that exist now keep seeing every company; new ones start with none.
ALTER TABLE "User" ADD COLUMN "allCompanies" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "companyIds" TEXT[];
ALTER TABLE "User" ALTER COLUMN "allCompanies" SET DEFAULT false;
