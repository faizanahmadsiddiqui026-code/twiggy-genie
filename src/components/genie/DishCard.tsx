"use client";

import type { GenieDishCardDto } from "@/types/genie";

interface DishCardProps {
  dish: GenieDishCardDto;
  onAddDish?: (dishId: string, dishName: string) => void;
  disabled?: boolean;
}

const VEG_BADGE: Record<
  GenieDishCardDto["vegType"],
  { label: string; dot: string }
> = {
  veg: { label: "Veg", dot: "bg-emerald-600" },
  egg: { label: "Egg", dot: "bg-amber-500" },
  nonveg: { label: "Non-Veg", dot: "bg-rose-600" },
};

export function DishCard({ dish, onAddDish, disabled = false }: DishCardProps) {
  const badge = VEG_BADGE[dish.vegType];

  return (
    <article className="flex flex-col justify-between rounded-2xl border border-border-warm bg-surface p-4 shadow-sm transition-shadow hover:shadow-md">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <span
              className="inline-flex h-4 w-4 items-center justify-center rounded border border-stone-300"
              title={badge.label}
            >
              <span className={`h-2 w-2 rounded-full ${badge.dot}`} />
            </span>
            <h4 className="text-sm font-bold text-foreground">{dish.name}</h4>
          </div>
          <span className="shrink-0 text-sm font-extrabold text-foreground">
            ₹{dish.price}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="rounded-full bg-amber-50 px-2 py-0.5 font-semibold text-amber-800">
            ★ {dish.rating.toFixed(1)}
          </span>
          <span className="rounded-full bg-stone-100 px-2 py-0.5 text-stone-600">
            {dish.prepMinutes} mins prep
          </span>
          <span className="rounded-full bg-orange-50 px-2 py-0.5 text-orange-800">
            Spice {dish.spiceLevel}/5
          </span>
          {dish.jainFriendly ? (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700">
              Jain
            </span>
          ) : null}
        </div>

        {dish.allergens.length > 0 ? (
          <p className="mt-2 text-[11px] text-stone-500">
            Contains: {dish.allergens.join(", ")}
          </p>
        ) : (
          <p className="mt-2 text-[11px] text-stone-400">
            No flagged dataset allergens
          </p>
        )}
      </div>

      {onAddDish ? (
        <div className="mt-3 flex items-center justify-between border-t border-border-warm pt-3">
          <span className="font-mono text-[10px] text-stone-400">
            {dish.dishId}
          </span>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onAddDish(dish.dishId, dish.name)}
            className="rounded-full bg-accent px-3.5 py-1 text-xs font-semibold text-white transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Add to cart
          </button>
        </div>
      ) : null}
    </article>
  );
}
