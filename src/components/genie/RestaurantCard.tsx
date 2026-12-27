"use client";

import type { GenieRestaurantCardDto } from "@/types/genie";

interface RestaurantCardProps {
  restaurant: GenieRestaurantCardDto;
  onBrowseMenu?: (restaurantId: string, restaurantName: string) => void;
  disabled?: boolean;
}

function cleanUntrustedDescription(raw: string): string {
  const match = /^\[UNTRUSTED_DATA:\s*"([\s\S]*)"\]$/.exec(raw.trim());
  if (!match) {
    return raw;
  }
  try {
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return match[1];
  }
}

export function RestaurantCard({
  restaurant,
  onBrowseMenu,
  disabled = false,
}: RestaurantCardProps) {
  const priceLabel = "₹".repeat(Math.max(1, Math.min(4, restaurant.priceBand)));
  const etaLabel = restaurant.deliveryEta?.available
    ? `${restaurant.deliveryEta.etaMinutes} mins • ${restaurant.deliveryEta.distanceKm} km`
    : "ETA unavailable";

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-border-warm bg-surface p-4 shadow-sm transition-shadow hover:shadow-md">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div>
            <h4 className="text-sm font-bold text-foreground">
              {restaurant.restaurantName}
            </h4>
            <p className="text-xs text-stone-500">
              {restaurant.cuisine} • {restaurant.city} • {priceLabel}
            </p>
          </div>
          <span className="shrink-0 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800">
            ★ {restaurant.rating.toFixed(1)}
          </span>
        </div>

        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-stone-600">
          {cleanUntrustedDescription(
            restaurant.untrustedDescription ?? restaurant.description ?? "",
          )}
        </p>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border-warm pt-3">
        <div className="flex items-center gap-2 text-[11px]">
          <span
            className={`rounded-full px-2 py-0.5 font-semibold ${
              restaurant.isOpen
                ? "bg-emerald-50 text-emerald-700"
                : "bg-stone-100 text-stone-500"
            }`}
          >
            {restaurant.isOpen ? "Open" : "Closed"}
          </span>
          <span className="text-stone-500">{etaLabel}</span>
        </div>

        {onBrowseMenu ? (
          <button
            type="button"
            disabled={disabled || !restaurant.isOpen}
            onClick={() =>
              onBrowseMenu(restaurant.restaurantId, restaurant.restaurantName)
            }
            className="rounded-full bg-surface-muted px-3 py-1 text-xs font-semibold text-accent transition-colors hover:bg-accent hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            View menu
          </button>
        ) : null}
      </div>
    </article>
  );
}
