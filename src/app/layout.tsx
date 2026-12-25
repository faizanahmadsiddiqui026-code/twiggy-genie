import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Twiggy Genie — Your cravings. Your preferences. Your Genie.",
  description:
    "AI-powered food ordering platform built for personalized discovery, dietary and allergen safety, and MCP-driven commerce.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-background text-foreground selection:bg-orange-100 selection:text-orange-900">
        {children}
      </body>
    </html>
  );
}
