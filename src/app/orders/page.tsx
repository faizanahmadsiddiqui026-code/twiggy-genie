import type { Metadata } from "next";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { OrdersListClient } from "@/components/OrdersListClient";

export const metadata: Metadata = {
  title: "Your Orders — Twiggy Genie",
  description: "Track your active and past Twiggy Genie food orders.",
};

export default function OrdersPage() {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <OrdersListClient />
      </main>
      <Footer />
    </div>
  );
}
