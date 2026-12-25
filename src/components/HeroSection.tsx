const PLATFORM_STATS = [
  { label: "Curated Restaurants", value: "120" },
  { label: "Verified Dishes", value: "3,000" },
  { label: "Cities in India", value: "6" },
] as const;

const PILLARS = [
  {
    title: "Dietary & Allergen Guardrails",
    detail: "Veg, egg, non-veg, Jain-friendly flags, and allergen-aware filtering.",
  },
  {
    title: "Remote MCP Commerce Layer",
    detail: "Structured restaurant discovery, menu lookup, cart validation, and ETA calculation.",
  },
  {
    title: "Genie Ordering Assistant",
    detail: "Preference-driven meal assistance designed to clarify and confirm before placing orders.",
  },
] as const;

export function HeroSection() {
  return (
    <section className="relative overflow-hidden border-b border-border-warm bg-gradient-to-b from-surface to-background">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 right-0 h-80 w-80 rounded-full bg-orange-200/35 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute bottom-0 left-0 h-64 w-64 rounded-full bg-amber-100/50 blur-3xl"
      />

      <div className="relative mx-auto grid max-w-6xl gap-12 px-4 py-16 sm:px-6 sm:py-24 lg:grid-cols-12 lg:items-center lg:gap-10 lg:px-8">
        <div className="lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-surface-muted px-3.5 py-1.5 text-xs font-semibold tracking-wide text-orange-800 uppercase">
            <span className="h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
            AI-Powered Food Ordering Platform
          </div>

          <h1 className="mt-6 text-4xl font-extrabold tracking-tight text-foreground sm:text-5xl lg:text-6xl lg:leading-[1.08]">
            Your cravings.{" "}
            <span className="text-accent">Your preferences.</span>{" "}
            Your Genie.
          </h1>

          <p className="mt-6 max-w-2xl text-base leading-relaxed text-stone-600 sm:text-lg">
            Twiggy Genie brings together a structured food commerce backend, a remote MCP
            server, and an intelligent ordering assistant tailored around your diet,
            allergens, spice level, and budget.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-4">
            <a
              href="#features"
              className="inline-flex items-center gap-2 rounded-full bg-accent px-6 py-3.5 text-sm font-semibold text-white shadow-md shadow-orange-500/25 transition-all hover:-translate-y-0.5 hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              Get Started
              <svg
                viewBox="0 0 20 20"
                fill="currentColor"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <path
                  fillRule="evenodd"
                  d="M3 10a.75.75 0 0 1 .75-.75h10.638L10.23 5.29a.75.75 0 1 1 1.04-1.08l5.5 5.25a.75.75 0 0 1 0 1.08l-5.5 5.25a.75.75 0 1 1-1.04-1.08l4.158-3.96H3.75A.75.75 0 0 1 3 10Z"
                  clipRule="evenodd"
                />
              </svg>
            </a>

            <a
              href="#platform"
              className="inline-flex items-center justify-center rounded-full border border-border-warm bg-surface px-6 py-3.5 text-sm font-semibold text-stone-700 transition-colors hover:border-orange-300 hover:text-foreground"
            >
              Explore Platform
            </a>
          </div>

          <dl className="mt-12 grid grid-cols-3 gap-4 border-t border-border-warm pt-8 sm:max-w-lg">
            {PLATFORM_STATS.map((stat) => (
              <div key={stat.label}>
                <dt className="text-xs font-medium text-stone-500 sm:text-sm">{stat.label}</dt>
                <dd className="mt-1 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  {stat.value}
                </dd>
              </div>
            ))}
          </dl>
        </div>

        <div id="platform" className="lg:col-span-5">
          <div className="rounded-3xl border border-border-warm bg-surface p-6 shadow-xl shadow-orange-950/5 sm:p-8">
            <div className="flex items-center justify-between border-b border-border-warm pb-4">
              <div>
                <p className="text-xs font-semibold tracking-wider text-accent uppercase">
                  Platform Architecture
                </p>
                <h2 className="mt-1 text-lg font-bold text-foreground">
                  Built for Safe Food Commerce
                </h2>
              </div>
              <span className="rounded-full bg-surface-muted px-3 py-1 font-mono text-xs font-medium text-orange-800">
                Phase 1
              </span>
            </div>

            <ul className="mt-6 space-y-5">
              {PILLARS.map((pillar, index) => (
                <li key={pillar.title} className="flex gap-3.5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-surface-muted text-xs font-bold text-accent">
                    0{index + 1}
                  </span>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">{pillar.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-stone-600">{pillar.detail}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
