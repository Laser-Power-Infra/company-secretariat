import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui";
import { CompanyForm } from "@/components/company-forms";

export default async function NewCompanyPage() {
  const user = await requireUser();
  if (user.companyIds) notFound(); // a new company would be one they cannot see
  return (
    <>
      <PageHeader title="New company" sub="It is saved as a Draft. Add its directors, people and licences next, then activate it to list its filings." />
      <Card>
        <CompanyForm />
      </Card>
    </>
  );
}
