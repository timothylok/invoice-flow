import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "../auth-forms";

export const metadata: Metadata = { title: "Sign in" };

async function Form({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  return <LoginForm next={next} linkError={sp.error === "link"} />;
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <>
      <h1 className="mb-1 text-2xl font-semibold tracking-tight">Welcome back</h1>
      <p className="mb-6 text-sm text-muted-foreground">Sign in to your InvoiceFlow account.</p>
      <Suspense>
        <Form searchParams={props.searchParams} />
      </Suspense>
    </>
  );
}
