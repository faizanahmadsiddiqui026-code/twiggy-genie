"use client";

interface GenieWelcomeProps {
  userName: string;
  city: string;
  diet: string;
  allergens: string[];
  defaultBudget: number | null;
}

export function GenieWelcome({
  userName,
  city,
  diet,
  allergens,
  defaultBudget,
}: GenieWelcomeProps) {
  return (
    <section className="rounded-3xl border border-border-warm bg-surface p-6 shadow-sm sm:p-8">
      <p className="text-xs font-semibold tracking-wider text-accent uppercase">
        Twiggy Genie AI
      </p>
      <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
        Hi {userName}, what are you craving today?
      </h1>
      <p className="mt-2 max-w-xl text-sm leading-relaxed text-stone-600">
        Ask in natural language to discover restaurants, check dietary-safe
        menus, build your cart, and preview checkout with explicit confirmation.
      </p>

      <div className="mt-4 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full bg-surface-muted px-3 py-1 font-semibold text-orange-800">
          City: {city}
        </span>
        <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-800 capitalize">
          Diet: {diet}
        </span>
        <span className="rounded-full bg-stone-100 px-3 py-1 font-medium text-stone-700">
          Allergens: {allergens.length > 0 ? allergens.join(", ") : "None"}
        </span>
        <span className="rounded-full bg-stone-100 px-3 py-1 font-medium text-stone-700">
          Budget: {defaultBudget != null ? `₹${defaultBudget}` : "Flexible"}
        </span>
      </div>
    </section>
  );
}
