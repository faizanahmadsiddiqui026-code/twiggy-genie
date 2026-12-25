import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { ProfileClient } from "@/components/ProfileClient";

export const metadata: Metadata = {
  title: "Your Profile — Twiggy Genie",
  description:
    "Manage your Twiggy Genie delivery address, dietary preferences, allergens, and meal budget.",
};

export default function ProfilePage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <ProfileClient />
      </main>
      <Footer />
    </div>
  );
}
