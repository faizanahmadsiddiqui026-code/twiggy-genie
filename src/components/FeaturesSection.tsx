import type { ReactNode } from "react";

interface FeatureItem {
  title: string;
  description: string;
  badge: string;
  icon: ReactNode;
}

function FeatureCard({ title, description, badge, icon }: FeatureItem) {
  return (
    <article className="group flex flex-col justify-between rounded-2xl border border-border-warm bg-surface p-6 transition-all hover:-translate-y-0.5 hover:border-orange-200 hover:shadow-lg hover:shadow-orange-950/5">
      <div>
        <div className="flex items-center justify-between">
          <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-surface-muted text-accent transition-colors group-hover:bg-accent group-hover:text-white">
            {icon}
          </div>
          <span className="rounded-full border border-border-warm bg-background px-2.5 py-1 text-xs font-medium text-stone-600">
            {badge}
          </span>
        </div>

        <h3 className="mt-5 text-lg font-bold tracking-tight text-foreground">{title}</h3>
        <p className="mt-2 text-sm leading-relaxed text-stone-600">{description}</p>
      </div>
    </article>
  );
}

const FEATURES: FeatureItem[] = [
  {
    title: "Dietary & Allergen Precision",
    badge: "Safety First",
    description:
      "Filter menus around vegetarian, egg, non-veg, and Jain preferences while strictly avoiding declared allergens like peanuts, dairy, gluten, soy, or shellfish.",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10Z" />
        <path d="m9 12 2 2 4-4" />
      </svg>
    ),
  },
  {
    title: "Food Commerce Backend",
    badge: "PostgreSQL + Prisma",
    description:
      "Structured restaurant, dish, cart, and order models backed by PostgreSQL and Zod validation for reliable pricing, prep times, and delivery ETAs.",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <ellipse cx="12" cy="5" rx="9" ry="3" />
        <path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5" />
        <path d="M3 12c0 1.66 4 3 9 3s9-1.34 9-3" />
      </svg>
    ),
  },
  {
    title: "Remote MCP Server",
    badge: "Model Context Protocol",
    description:
      "Expose clean, typed commerce tools using the Official MCP TypeScript SDK so AI clients can browse menus, verify availability, and manage carts safely.",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <rect x="2" y="6" width="20" height="12" rx="2" />
        <path d="M6 12h.01" />
        <path d="M10 12h.01" />
        <path d="M14 12h4" />
      </svg>
    ),
  },
  {
    title: "Genie Ordering Assistant",
    badge: "AI Concierge",
    description:
      "Understands natural cravings, asks clarifying questions when orders are ambiguous, and confirms totals and preferences before finalizing any order.",
    icon: (
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="h-5 w-5"
        aria-hidden="true"
      >
        <path d="M12 3v3" />
        <path d="M18.36 5.64 16.24 7.76" />
        <path d="M21 12h-3" />
        <path d="M5.64 5.64 7.76 7.76" />
        <path d="M3 12h3" />
        <path d="M12 18a6 6 0 1 0 0-12 6 6 0 0 0 0 12Z" />
      </svg>
    ),
  },
];

export function FeaturesSection() {
  return (
    <section id="features" className="mx-auto w-full max-w-6xl px-4 py-16 sm:px-6 sm:py-24 lg:px-8">
      <div className="max-w-2xl">
        <p className="text-xs font-semibold tracking-wider text-accent uppercase">
          Core Capabilities
        </p>
        <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">
          Everything needed for thoughtful food ordering
        </h2>
        <p className="mt-4 text-base leading-relaxed text-stone-600">
          Designed around clean engineering boundaries—separating commerce data, MCP tool
          execution, and conversational guidance.
        </p>
      </div>

      <div className="mt-10 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
        {FEATURES.map((feature) => (
          <FeatureCard key={feature.title} {...feature} />
        ))}
      </div>
    </section>
  );
}
