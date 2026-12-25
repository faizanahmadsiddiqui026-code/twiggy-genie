"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  PreferenceFields,
  type DietOption,
} from "@/components/PreferenceFields";
import { fetchWithCsrf } from "@/lib/client/csrf";

interface ProfileUser {
  id: string;
  name: string;
  email: string;
  city: string;
  address: string;
  latitude: number | null;
  longitude: number | null;
  preference: {
    diet: DietOption;
    allergens: string[];
    defaultBudget: number | null;
  } | null;
}

export function ProfileClient() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<ProfileUser | null>(null);
  const [name, setName] = useState("");
  const [city, setCity] = useState("");
  const [address, setAddress] = useState("");
  const [diet, setDiet] = useState<DietOption>("veg");
  const [allergens, setAllergens] = useState<string[]>([]);
  const [defaultBudget, setDefaultBudget] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;

    async function loadProfile() {
      try {
        const res = await fetch("/api/profile", {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        if (res.status === 401) {
          if (active) {
            setUser(null);
            setLoading(false);
          }
          return;
        }

        const payload = (await res.json()) as {
          user?: ProfileUser;
          error?: string;
        };

        if (!res.ok || !payload.user) {
          if (active) {
            setError(payload.error || "Unable to load profile.");
            setLoading(false);
          }
          return;
        }

        if (active) {
          const loaded = payload.user;
          setUser(loaded);
          setName(loaded.name);
          setCity(loaded.city);
          setAddress(loaded.address);
          setDiet(loaded.preference?.diet ?? "veg");
          setAllergens(loaded.preference?.allergens ?? []);
          setDefaultBudget(
            loaded.preference?.defaultBudget != null
              ? String(loaded.preference.defaultBudget)
              : "",
          );
          setLoading(false);
        }
      } catch {
        if (active) {
          setError("Failed to fetch your profile.");
          setLoading(false);
        }
      }
    }

    void loadProfile();
    return () => {
      active = false;
    };
  }, []);

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setSaving(true);

    try {
      const trimmedBudget = defaultBudget.trim();
      const parsedBudget =
        trimmedBudget.length > 0 ? Number(trimmedBudget) : null;

      const res = await fetchWithCsrf("/api/profile", {
        method: "PUT",
        body: JSON.stringify({
          name,
          city,
          address,
          diet,
          allergens,
          defaultBudget: parsedBudget,
        }),
      });

      const payload = (await res.json()) as {
        user?: ProfileUser;
        error?: string;
        details?: { path: string; message: string }[];
      };

      if (!res.ok || !payload.user) {
        const detailMsg = payload.details?.[0]?.message;
        setError(detailMsg || payload.error || "Unable to save profile.");
        return;
      }

      setUser(payload.user);
      setAllergens(payload.user.preference?.allergens ?? []);
      setSuccess("Profile and dietary preferences saved.");
    } catch {
      setError("Network error while saving profile.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    try {
      await fetchWithCsrf("/api/auth/logout", { method: "POST" });
    } finally {
      router.push("/login");
      router.refresh();
    }
  }

  if (loading) {
    return (
      <div className="rounded-3xl border border-border-warm bg-surface p-8 text-center text-sm text-stone-600">
        Loading your Twiggy Genie profile...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="rounded-3xl border border-border-warm bg-surface p-8 text-center shadow-xl shadow-orange-950/5">
        <h1 className="text-2xl font-extrabold text-foreground">
          Sign in to view your profile
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          Your delivery address, dietary preferences, and allergen guardrails are
          protected behind authentication.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/login"
            className="rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
          >
            Sign In
          </Link>
          <Link
            href="/signup"
            className="rounded-full border border-border-warm bg-background px-6 py-2.5 text-sm font-semibold text-stone-700 transition-colors hover:border-orange-300"
          >
            Create Account
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-border-warm bg-surface p-6 shadow-sm sm:p-8">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full border border-orange-200 bg-surface-muted px-3 py-1 text-xs font-semibold text-orange-800 uppercase">
            Authenticated Account
          </span>
          <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
            {user.name}
          </h1>
          <p className="mt-1 text-sm text-stone-600">{user.email}</p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="rounded-full border border-border-warm bg-background px-5 py-2.5 text-sm font-semibold text-stone-700 transition-colors hover:border-red-300 hover:text-red-700"
        >
          Sign Out
        </button>
      </div>

      <form
        onSubmit={handleSave}
        className="space-y-5 rounded-3xl border border-border-warm bg-surface p-6 shadow-xl shadow-orange-950/5 sm:p-8"
      >
        <div>
          <h2 className="text-lg font-bold text-foreground">
            Delivery & Preference Settings
          </h2>
          <p className="mt-1 text-sm text-stone-600">
            Update your location, dietary rules, allergen exclusions, and default
            meal budget.
          </p>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            {error}
          </div>
        )}

        {success && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-800"
          >
            {success}
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label
              htmlFor="profile-name"
              className="block text-sm font-semibold text-foreground"
            >
              Full name
            </label>
            <input
              id="profile-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border-warm bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-accent"
            />
          </div>

          <div>
            <label
              htmlFor="profile-city"
              className="block text-sm font-semibold text-foreground"
            >
              City
            </label>
            <input
              id="profile-city"
              type="text"
              required
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className="mt-1.5 w-full rounded-xl border border-border-warm bg-background px-3.5 py-2.5 text-sm text-foreground outline-none transition-colors focus:border-accent"
            />
          </div>
        </div>

        <div>
          <label
            htmlFor="profile-address"
            className="block text-sm font-semibold text-foreground"
          >
            Delivery address
          </label>
          <input
            id="profile-address"
            type="text"
            required
            value={address}
            onChange={(e) => setAddress(e.target.value)}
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

        <div className="flex justify-end pt-2">
          <button
            type="submit"
            disabled={saving}
            className="rounded-full bg-accent px-6 py-3 text-sm font-semibold text-white shadow-md shadow-orange-500/20 transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
          >
            {saving ? "Saving changes..." : "Save Changes"}
          </button>
        </div>
      </form>
    </div>
  );
}
