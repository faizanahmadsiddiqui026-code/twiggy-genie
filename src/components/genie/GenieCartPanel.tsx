"use client";

import { GenieCartItem } from "@/components/genie/GenieCartItem";
import type { GenieCartDto, PendingCheckoutSafeDto } from "@/types/genie";

interface GenieCartPanelProps {
  cart: GenieCartDto | null;
  loading: boolean;
  mutating: boolean;
  pendingCheckout: PendingCheckoutSafeDto | null;
  onRefreshCart: () => Promise<void>;
  onUpdateQuantity: (cartItemId: string, quantity: number) => Promise<void>;
  onRemoveItem: (cartItemId: string) => Promise<void>;
  onRequestPreview: () => void;
  disabled?: boolean;
}

export function GenieCartPanel({
  cart,
  loading,
  mutating,
  pendingCheckout,
  onRefreshCart,
  onUpdateQuantity,
  onRemoveItem,
  onRequestPreview,
  disabled = false,
}: GenieCartPanelProps) {
  const deliveryFee = pendingCheckout?.deliveryCharge ?? 0;
  const subtotal = cart?.subtotal ?? 0;
  const finalTotal = subtotal + deliveryFee;
  const budget = cart?.defaultBudget ?? null;
  const budgetDiff = budget != null ? budget - finalTotal : null;

  return (
    <aside className="flex h-full flex-col bg-surface">
      <div className="flex items-center justify-between border-b border-border-warm px-4 py-3.5">
        <div>
          <h2 className="text-sm font-extrabold text-foreground">Live Cart</h2>
          <p className="text-[11px] text-stone-500">
            Synced via MCP view_cart
          </p>
        </div>
        <button
          type="button"
          onClick={() => void onRefreshCart()}
          disabled={loading}
          className="rounded-full border border-border-warm px-2.5 py-1 text-[11px] font-semibold text-stone-600 hover:bg-surface-muted disabled:opacity-50"
        >
          {loading ? "Syncing..." : "Sync"}
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4">
        {loading && !cart ? (
          <p className="text-xs text-stone-500">Loading your cart...</p>
        ) : !cart || cart.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border-warm bg-background/60 p-5 text-center">
            <p className="text-xs font-semibold text-foreground">
              Your cart is empty
            </p>
            <p className="mt-1 text-[11px] text-stone-500">
              Ask Genie to search restaurants or add an eligible dish to start
              building your meal.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {cart.restaurant ? (
              <div className="rounded-2xl bg-surface-muted px-3.5 py-2.5">
                <p className="text-[11px] font-semibold text-accent uppercase">
                  Restaurant
                </p>
                <p className="text-xs font-bold text-foreground">
                  {cart.restaurant.restaurantName}
                </p>
                <p className="text-[11px] text-stone-600">
                  {cart.restaurant.cuisine} • {cart.restaurant.city}
                </p>
              </div>
            ) : null}

            <ul className="space-y-2.5">
              {cart.items.map((item) => (
                <GenieCartItem
                  key={item.cartItemId}
                  item={item}
                  busy={mutating}
                  onUpdateQuantity={onUpdateQuantity}
                  onRemoveItem={onRemoveItem}
                />
              ))}
            </ul>
          </div>
        )}
      </div>

      <div className="border-t border-border-warm bg-background/80 p-4">
        <dl className="space-y-1.5 text-xs">
          <div className="flex justify-between text-stone-600">
            <dt>Subtotal</dt>
            <dd>₹{subtotal}</dd>
          </div>
          <div className="flex justify-between text-stone-600">
            <dt>Delivery fee</dt>
            <dd>₹{deliveryFee}</dd>
          </div>
          <div className="flex justify-between border-t border-border-warm pt-1.5 text-sm font-extrabold text-foreground">
            <dt>Total</dt>
            <dd>₹{finalTotal}</dd>
          </div>
        </dl>

        {budget != null && budgetDiff != null ? (
          <div
            className={`mt-3 rounded-xl px-3 py-2 text-[11px] font-semibold ${
              budgetDiff >= 0
                ? "bg-emerald-50 text-emerald-800"
                : "bg-amber-50 text-amber-800"
            }`}
          >
            {budgetDiff >= 0
              ? `₹${budgetDiff} under your ₹${budget} budget`
              : `₹${Math.abs(budgetDiff)} above your ₹${budget} budget`}
          </div>
        ) : null}

        {pendingCheckout ? (
          <div className="mt-2.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2 text-[11px] text-orange-900">
            <p className="font-bold">Checkout Preview: {pendingCheckout.status}</p>
            <p>
              Total ₹{pendingCheckout.totalAmount} • Expires{" "}
              {new Date(pendingCheckout.expiresAt).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
          </div>
        ) : null}

        <button
          type="button"
          disabled={!cart || cart.items.length === 0 || disabled}
          onClick={onRequestPreview}
          className="mt-3 w-full rounded-full bg-accent px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-orange-500/20 transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          Preview &amp; Checkout
        </button>
      </div>
    </aside>
  );
}
