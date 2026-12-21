import type { Metadata } from "next";
import { PageHeader } from "@/components/layout/page-header";
import { CustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "Add customer" };

export default function NewCustomerPage() {
  return (
    <>
      <PageHeader title="Add customer" />
      <div className="max-w-2xl">
        <CustomerForm />
      </div>
    </>
  );
}
