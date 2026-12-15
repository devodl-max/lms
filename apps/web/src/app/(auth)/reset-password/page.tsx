import Link from "next/link";
import type { Metadata } from "next";
import { createClient } from "@/lib/supabase/server";
import { AuthCard } from "../_components/auth-card";
import { ResetPasswordForm } from "./password-forms";

export const metadata: Metadata = { title: "Choose a new password" };
export const dynamic = "force-dynamic";

export default async function ResetPasswordPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return (
      <AuthCard title="This link has expired" subtitle="Password links work once and expire after 1 hour.">
        <Link href="/forgot-password" className="font-semibold text-primary hover:underline">Request a new reset link →</Link>
      </AuthCard>
    );
  }
  return (
    <AuthCard title="Choose a new password" subtitle={`For ${user.email}. You will sign in again with the new password.`}>
      <ResetPasswordForm />
    </AuthCard>
  );
}
