import type { Metadata } from "next";
import { AuthCard } from "@/components/AuthCard";
import { LoginForm } from "@/components/LoginForm";

export const metadata: Metadata = {
  title: "Sign In — Twiggy Genie",
  description: "Sign in to manage your Twiggy Genie preferences and profile.",
};

export default function LoginPage() {
  return (
    <AuthCard
      badge="Welcome Back"
      title="Sign in to Twiggy Genie"
      subtitle="Access your saved delivery address, dietary rules, and allergen profile."
    >
      <LoginForm />
    </AuthCard>
  );
}
