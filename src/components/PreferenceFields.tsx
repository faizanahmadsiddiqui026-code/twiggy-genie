"use client";

import { useState } from "react";

export type DietOption = "veg" | "jain" | "eggetarian" | "nonveg";

const DIET_OPTIONS: readonly { value: DietOption; label: string }[] = [
  { value: "veg", label: "Vegetarian" },
  { value: "jain", label: "Jain" },
  { value: "eggetarian", label: "Eggetarian" },
  { value: "nonveg", label: "Non-Vegetarian" },
] as const;

const COMMON_ALLERGENS = [
  "peanut",
  "dairy",
  "gluten",
  "soy",
  "tree_nut",
  "egg",
  "shellfish",
] as const;

interface PreferenceFieldsProps {
  diet: DietOption;
  onDietChange: (diet: DietOption) => void;
  allergens: string[];
  onAllergensChange: (allergens: string[]) => void;
  defaultBudget: string;
  onDefaultBudgetChange: (budget: string) => void;
}

export function PreferenceFields({
  diet,
  onDietChange,
  allergens,
  onAllergensChange,
  defaultBudget,
  onDefaultBudgetChange,
}: PreferenceFieldsProps) {
  const [customAllergen, setCustomAllergen] = useState("");

  function toggleAllergen(item: string) {
    if (allergens.includes(item)) {
      onAllergensChange(allergens.filter((a) => a !== item));
    } else {
      onAllergensChange([...allergens, item]);
    }
  }

  function addCustomAllergens() {
    const parts = customAllergen
      .split(/[;,]/)
      .map((item) => item.trim().toLowerCase())
      .filter((item) => item.length > 0 && !allergens.includes(item));

    if (parts.length > 0) {
      onAllergensChange([...allergens, ...parts]);
    }
    setCustomAllergen("");
  }

  const customTags = allergens.filter(
    (item) => !(COMMON_ALLERGENS as readonly string[]).includes(item),
  );

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="diet"
            className="block text-sm font-semibold text-foreground"
          >
            Dietary preference
          </label>
          <select
            id="diet"
            name="diet"
            value={diet}
            onChange={(e) => onDietChange(e.target.value as DietOption)}
            className="mt-1.5 w-full rounded-xl border border-border-warm bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-accent"
          >
            {DIET_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="defaultBudget"
            className="block text-sm font-semibold text-foreground"
          >
            Default budget (INR, optional)
          </label>
          <input
            id="defaultBudget"
            name="defaultBudget"
            type="number"
            min={1}
            max={100000}
            step={1}
            placeholder="e.g. 500"
            value={defaultBudget}
            onChange={(e) => onDefaultBudgetChange(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border-warm bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-accent"
          />
        </div>
      </div>

      <div>
        <span className="block text-sm font-semibold text-foreground">
          Allergens to avoid
        </span>
        <div className="mt-2 flex flex-wrap gap-2">
          {COMMON_ALLERGENS.map((item) => {
            const active = allergens.includes(item);
            return (
              <button
                key={item}
                type="button"
                onClick={() => toggleAllergen(item)}
                className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                  active
                    ? "border-accent bg-accent text-white"
                    : "border-border-warm bg-background text-stone-700 hover:border-orange-300"
                }`}
              >
                {item}
              </button>
            );
          })}
          {customTags.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => toggleAllergen(item)}
              className="rounded-full border border-accent bg-accent px-3 py-1.5 text-xs font-semibold text-white"
              title="Click to remove"
            >
              {item} ×
            </button>
          ))}
        </div>

        <div className="mt-2.5 flex gap-2">
          <input
            type="text"
            value={customAllergen}
            onChange={(e) => setCustomAllergen(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustomAllergens();
              }
            }}
            placeholder="Add other allergens (comma-separated)"
            className="flex-1 rounded-xl border border-border-warm bg-background px-3.5 py-2 text-sm text-foreground outline-none transition-colors focus:border-accent"
          />
          <button
            type="button"
            onClick={addCustomAllergens}
            className="rounded-xl border border-border-warm bg-surface-muted px-3.5 py-2 text-xs font-semibold text-orange-900 transition-colors hover:border-orange-300"
          >
            Add
          </button>
        </div>
      </div>
    </div>
  );
}
