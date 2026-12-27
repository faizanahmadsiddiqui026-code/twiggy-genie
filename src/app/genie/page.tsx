import type { Metadata } from "next";
import { GenieLayout } from "@/components/genie/GenieLayout";

export const metadata: Metadata = {
  title: "Genie AI Assistant — Twiggy Genie",
  description:
    "Chat with Twiggy Genie to discover dietary-safe dishes, manage your cart, preview checkout, and track orders live.",
};

export default function GeniePage() {
  return <GenieLayout />;
}
