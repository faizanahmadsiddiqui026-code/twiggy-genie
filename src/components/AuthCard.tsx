import type { ReactNode } from "react";
import { Footer } from "@/components/Footer";
import { Navbar } from "@/components/Navbar";

interface AuthCardProps {
  badge: string;
  title: string;
  subtitle: string;
  children: ReactNode;
}

export function AuthCard({ badge, title, subtitle, children }: AuthCardProps) {
  return (
    <div className="flex min-h-screen flex-col">
      <Navbar />
      <main className="flex flex-1 items-center justify-center px-4 py-12 sm:px-6 lg:px-8">
        <div className="w-full max-w-xl rounded-3xl border border-border-warm bg-surface p-6 shadow-xl shadow-orange-950/5 sm:p-8">
          <span className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-surface-muted px-3 py-1 text-xs font-semibold tracking-wide text-orange-800 uppercase">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
            {badge}
          </span>
          <h1 className="mt-4 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
            {title}
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-stone-600">{subtitle}</p>
          <div className="mt-6">{children}</div>
        </div>
      </main>
      <Footer />
    </div>
  );
}
