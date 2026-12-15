import type { Metadata } from "next";
import { AuthCard } from "../_components/auth-card";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Forgot password" };

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const expired = sp.error === "expired";
  return (
    <AuthCard title="Forgot your password?" subtitle="Enter your login ID (email). We will email you a link to choose a new password.">
      {expired ? <p role="alert" className="mb-4 rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">That reset link has expired or was already used. Request a new one below.</p> : null}
      <ForgotForm />
    </AuthCard>
  );
}
