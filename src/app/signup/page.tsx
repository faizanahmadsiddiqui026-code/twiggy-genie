import type { Metadata } from "next";
import { AuthCard } from "@/components/AuthCard";
import { SignupForm } from "@/components/SignupForm";

export const metadata: Metadata = {
  title: "Sign Up — Twiggy Genie",
  description:
    "Create your Twiggy Genie account with dietary preferences, allergen exclusions, and delivery details.",
};

export default function SignupPage() {
  return (
    <AuthCard
      badge="Create Account"
      title="Join Twiggy Genie"
      subtitle="Set your delivery city, dietary preference, and allergen guardrails from the start."
    >
      <SignupForm />
    </AuthCard>
  );
}
