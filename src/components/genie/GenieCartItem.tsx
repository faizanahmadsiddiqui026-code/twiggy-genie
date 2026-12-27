"use client";

import type { GenieCartItemDto } from "@/types/genie";

interface GenieCartItemProps {
  item: GenieCartItemDto;
  onUpdateQuantity: (cartItemId: string, quantity: number) => Promise<void>;
  onRemoveItem: (cartItemId: string) => Promise<void>;
  busy?: boolean;
}

export function GenieCartItem({
  item,
  onUpdateQuantity,
  onRemoveItem,
  busy = false,
}: GenieCartItemProps) {
  return (
    <li className="rounded-2xl border border-border-warm bg-background p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs font-bold text-foreground">
            {item.dishName}
          </p>
          <p className="mt-0.5 text-[11px] text-stone-500">
            ₹{item.unitPrice} each
          </p>
        </div>
        <span className="shrink-0 text-xs font-bold text-foreground">
          ₹{item.itemTotal}
        </span>
      </div>

      <div className="mt-2.5 flex items-center justify-between">
        <div className="inline-flex items-center rounded-full border border-border-warm bg-surface">
          <button
            type="button"
            disabled={busy}
            aria-label={`Decrease quantity of ${item.dishName}`}
            onClick={() =>
              item.quantity <= 1
                ? void onRemoveItem(item.cartItemId)
                : void onUpdateQuantity(item.cartItemId, item.quantity - 1)
            }
            className="px-2.5 py-0.5 text-xs font-bold text-stone-700 hover:text-accent disabled:opacity-40"
          >
            −
          </button>
          <span className="px-2 text-xs font-semibold text-foreground">
            {item.quantity}
          </span>
          <button
            type="button"
            disabled={busy}
            aria-label={`Increase quantity of ${item.dishName}`}
            onClick={() =>
              void onUpdateQuantity(item.cartItemId, item.quantity + 1)
            }
            className="px-2.5 py-0.5 text-xs font-bold text-stone-700 hover:text-accent disabled:opacity-40"
          >
            +
          </button>
        </div>

        <button
          type="button"
          disabled={busy}
          onClick={() => void onRemoveItem(item.cartItemId)}
          className="text-[11px] font-medium text-stone-500 hover:text-rose-600 disabled:opacity-40"
        >
          Remove
        </button>
      </div>
    </li>
  );
}
