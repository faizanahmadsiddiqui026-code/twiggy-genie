"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  PreferenceFields,
  type DietOption,
} from "@/components/PreferenceFields";
import { fetchWithCsrf } from "@/lib/client/csrf";

const CITY_OPTIONS = [
  "Bengaluru",
  "Chennai",
  "Delhi",
  "Hyderabad",
  "Mumbai",
  "Pune",
] as const;

export function SignupForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [city, setCity] = useState<string>("Bengaluru");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<DietOption>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [defaultBudget, setDefaultBudget] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const trimmedBudget = defaultBudget.trim();
      const parsedBudget =
        trimmedBudget.length > 0 ? Number(trimmedBudget) : null;

      const response = await fetchWithCsrf("/api/auth/signup", {
        method: "POST",
        body: JSON.stringify({
          name,
          email,
          password,
          city,
          address,
          diet,
          allergens,
          defaultBudget: parsedBudget,
        }),
      });

      const payload = (await response.json()) as {
        error?: string;
        details?: { path: string; message: string }[];
      };

      if (!response.ok) {
        const detailMsg = payload.details?.[0]?.message;
        setError(detailMsg || payload.error || "Unable to create account.");
        return;
      }

      router.push("/profile");
      router.refresh();
    } catch {
      setError("Network error while creating your account. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      {error && (
        <div
          role="alert"
          className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
        >
          {error}
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="name"
            className="block text-sm font-semibold text-foreground"
          >
            Full name
          </label>
          <input
            id="name"
            name="name"
            type="text"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Aarav Sharma"
            className="mt-1.5 w-full rounded-xl border border-border-warm bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-accent"
          />
        </div>

        <div>
          <label
            htmlFor="email"
            className="block text-sm font-semibold text-foreground"
          >
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="aarav@example.com"
            className="mt-1.5 w-full rounded-xl border border-border-warm bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-accent"
          />
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="password"
            className="block text-sm font-semibold text-foreground"
          >
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            minLength={8}
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Minimum 8 characters"
            className="mt-1.5 w-full rounded-xl border border-border-warm bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-accent"
          />
        </div>

        <div>
          <label
            htmlFor="city"
            className="block text-sm font-semibold text-foreground"
          >
            City
          </label>
          <input
            id="city"
            name="city"
            type="text"
            list="twiggy-cities"
            required
            value={city}
            onChange={(e) => setCity(e.target.value)}
            className="mt-1.5 w-full rounded-xl border border-border-warm bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-accent"
          />
          <datalist id="twiggy-cities">
            {CITY_OPTIONS.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </div>
      </div>

      <div>
        <label
          htmlFor="address"
          className="block text-sm font-semibold text-foreground"
        >
          Delivery address
        </label>
        <input
          id="address"
          name="address"
          type="text"
          required
          value={address}
          onChange={(e) => setAddress(e.target.value)}
          placeholder="12th Main Road, Indiranagar, Bengaluru"
          className="mt-1.5 w-full rounded-xl border border-border-warm bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-accent"
        />
      </div>

      <div className="border-t border-border-warm pt-4">
        <PreferenceFields
          diet={diet}
          onDietChange={setDiet}
          allergens={allergens}
          onAllergensChange={setAllergens}
          defaultBudget={defaultBudget}
          onDefaultBudgetChange={setDefaultBudget}
        />
      </div>

      <button
        type="submit"
        disabled={submitting}
        className="w-full rounded-full bg-accent px-6 py-3 text-sm font-semibold text-white shadow-md shadow-orange-500/20 transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
      >
        {submitting ? "Creating your account..." : "Create Account"}
      </button>

      <p className="text-center text-sm text-stone-600">
        Already have an account?{" "}
        <Link href="/login" className="font-semibold text-accent hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}
