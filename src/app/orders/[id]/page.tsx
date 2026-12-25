import type { Metadata } from "next";
import { Suspense } from "react";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";
import { OrderDetailsClient } from "@/components/OrderDetailsClient";

export const metadata: Metadata = {
  title: "Order Tracking — Twiggy Genie",
  description: "Live status tracking and history for your Twiggy Genie order.",
};

async function OrderDetailContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <OrderDetailsClient orderId={id} />;
}

export default function OrderDetailPage(props: {
  params: Promise<{ id: string }>;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <Suspense
          fallback={
            <div className="rounded-3xl border border-border-warm bg-surface p-8 text-center text-sm text-stone-600">
              Loading order tracking details...
            </div>
          }
        >
          <OrderDetailContent params={props.params} />
        </Suspense>
      </main>
      <Footer />
    </div>
  );
}
