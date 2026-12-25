import { BrandLogo } from "@/components/BrandLogo";

export function Footer() {
  return (
    <footer className="mt-auto border-t border-border-warm bg-surface">
      <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-6 px-4 py-10 sm:flex-row sm:items-center sm:px-6 lg:px-8">
        <div>
          <BrandLogo size="sm" />
          <p className="mt-2 text-sm text-stone-600">
            Your cravings. Your preferences. Your Genie.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-sm text-stone-500">
          <a href="#features" className="transition-colors hover:text-foreground">
            Features
          </a>
          <a href="#platform" className="transition-colors hover:text-foreground">
            Platform
          </a>
          <span className="text-stone-400">Next.js • TypeScript • Tailwind CSS</span>
        </div>
      </div>
    </footer>
  );
}
