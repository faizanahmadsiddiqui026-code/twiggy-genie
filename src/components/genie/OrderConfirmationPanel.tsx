"use client";

import { useEffect, useState } from "react";
import type { PendingCheckoutSafeDto } from "@/types/genie";

export interface PreviewToolPayload {
  restaurant: {
    restaurantId: string;
    restaurantName: string;
    city: string;
    cuisine: string;
    isOpen: boolean;
  };
  items: Array<{
    dishId: string;
    dishName: string;
    quantity: number;
    unitPrice: number;
    itemTotal: number;
  }>;
  subtotal: number;
  deliveryCharge: number;
  total: number;
  deliveryAddress: string;
  deliveryEta: {
    available: boolean;
    etaMinutes?: number;
    distanceKm?: number;
    reason?: string;
  };
  confirmationExpiresAt: string;
  requiresHighValueAcknowledgement: boolean;
  highValueThreshold?: number;
  pendingCheckout?: PendingCheckoutSafeDto;
}

interface OrderConfirmationPanelProps {
  preview: PreviewToolPayload;
  activePendingCheckout: PendingCheckoutSafeDto | null;
  onConfirmAction: (
    action: "acknowledge_high_value" | "confirm_order" | "cancel_preview",
    pendingCheckoutId?: string,
  ) => Promise<void>;
  onRefreshPreview?: () => void;
  actionLoading?: boolean;
}

export function OrderConfirmationPanel({
  preview,
  activePendingCheckout,
  onConfirmAction,
  onRefreshPreview,
  actionLoading = false,
}: OrderConfirmationPanelProps) {
  const [ackChecked, setAckChecked] = useState(false);

  const pending =
    activePendingCheckout &&
    preview.pendingCheckout &&
    activePendingCheckout.id === preview.pendingCheckout.id
      ? activePendingCheckout
      : (preview.pendingCheckout ?? activePendingCheckout);

  const status = pending?.status ?? (preview.requiresHighValueAcknowledgement ? "HIGH_VALUE_ACK_REQUIRED" : "PENDING_CONFIRMATION");
  const expiresIso = pending?.expiresAt ?? preview.confirmationExpiresAt;
  const [expiredByTime, setExpiredByTime] = useState(false);

  useEffect(() => {
    const expiresMs = new Date(expiresIso).getTime();
    const remaining = expiresMs - Date.now();
    if (remaining <= 0) {
      const immediateTimer = setTimeout(() => setExpiredByTime(true), 0);
      return () => clearTimeout(immediateTimer);
    }
    const resetTimer = setTimeout(() => setExpiredByTime(false), 0);
    const expireTimer = setTimeout(() => setExpiredByTime(true), remaining);
    return () => {
      clearTimeout(resetTimer);
      clearTimeout(expireTimer);
    };
  }, [expiresIso]);

  const isExpired = status === "EXPIRED" || expiredByTime;
  const isConfirmed = status === "CONFIRMED";
  const isCancelled = status === "CANCELLED";
  const isInvalidated = status === "INVALIDATED";
  const needsHighValueAck =
    status === "HIGH_VALUE_ACK_REQUIRED" ||
    (Boolean(pending?.requiresHighValueAck) && !pending?.highValueAcknowledged);

  const etaSummary = preview.deliveryEta?.available
    ? `${preview.deliveryEta.etaMinutes} mins (${preview.deliveryEta.distanceKm} km)`
    : (preview.deliveryEta?.reason ?? "ETA unavailable");

  const expiresLabel = new Date(expiresIso).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  return (
    <section className="rounded-3xl border border-border-warm bg-surface p-5 shadow-md">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border-warm pb-3">
        <div>
          <p className="text-[11px] font-bold tracking-wider text-accent uppercase">
            Order Confirmation Preview
          </p>
          <h4 className="mt-0.5 text-base font-extrabold text-foreground">
            {preview.restaurant.restaurantName}
          </h4>
          <p className="text-xs text-stone-500">
            {preview.restaurant.cuisine} • {preview.restaurant.city}
          </p>
        </div>

        <span className="rounded-full bg-surface-muted px-3 py-1 font-mono text-[11px] font-semibold text-orange-800">
          Expires {expiresLabel}
        </span>
      </div>

      <ul className="mt-3 divide-y divide-border-warm text-xs">
        {preview.items.map((item) => (
          <li
            key={item.dishId}
            className="flex items-center justify-between gap-3 py-2"
          >
            <div>
              <p className="font-semibold text-foreground">{item.dishName}</p>
              <p className="text-[11px] text-stone-500">
                Qty {item.quantity} × ₹{item.unitPrice}
              </p>
            </div>
            <span className="font-semibold text-foreground">
              ₹{item.itemTotal}
            </span>
          </li>
        ))}
      </ul>

      <dl className="mt-3 space-y-1.5 border-t border-border-warm pt-3 text-xs">
        <div className="flex justify-between text-stone-600">
          <dt>Subtotal</dt>
          <dd>₹{preview.subtotal}</dd>
        </div>
        <div className="flex justify-between text-stone-600">
          <dt>Delivery charge</dt>
          <dd>₹{preview.deliveryCharge}</dd>
        </div>
        <div className="flex justify-between text-stone-600">
          <dt>Estimated delivery</dt>
          <dd>{etaSummary}</dd>
        </div>
        <div className="flex justify-between text-stone-600">
          <dt>Deliver to</dt>
          <dd className="max-w-xs truncate text-right font-medium">
            {preview.deliveryAddress}
          </dd>
        </div>
        <div className="flex justify-between border-t border-border-warm pt-2 text-sm font-extrabold text-foreground">
          <dt>Final Total</dt>
          <dd>₹{preview.total}</dd>
        </div>
      </dl>

      {isConfirmed ? (
        <div className="mt-4 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-semibold text-emerald-800">
          Order confirmed and placed via MCP.
        </div>
      ) : isCancelled ? (
        <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-stone-200 bg-stone-50 px-4 py-2.5 text-xs text-stone-600">
          <span>This preview was cancelled. No order was placed.</span>
        </div>
      ) : isInvalidated || isExpired ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900">
          <span>
            {isInvalidated
              ? "Your cart changed after this preview. Refresh preview to continue."
              : "This confirmation preview expired."}
          </span>
          {onRefreshPreview ? (
            <button
              type="button"
              disabled={actionLoading}
              onClick={onRefreshPreview}
              className="rounded-full bg-amber-700 px-3 py-1 text-[11px] font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              Refresh preview
            </button>
          ) : null}
        </div>
      ) : needsHighValueAck ? (
        <div className="mt-4 space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-xs">
          <p className="font-bold text-amber-900">
            High-Value Order Safeguard (&gt; ₹
            {preview.highValueThreshold ?? 2000})
          </p>
          <p className="leading-relaxed text-amber-800">
            Orders exceeding ₹2,000 require explicit acknowledgement first,
            followed by final order confirmation.
          </p>
          <label className="flex items-start gap-2 font-medium text-amber-950">
            <input
              type="checkbox"
              checked={ackChecked}
              onChange={(e) => setAckChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-accent"
            />
            <span>
              I acknowledge the ₹{preview.total} total and want to unlock final
              confirmation.
            </span>
          </label>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={!ackChecked || actionLoading}
              onClick={() =>
                void onConfirmAction("acknowledge_high_value", pending?.id)
              }
              className="rounded-full bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {actionLoading ? "Recording..." : "Acknowledge High-Value Order"}
            </button>
            <button
              type="button"
              disabled={actionLoading}
              onClick={() => void onConfirmAction("cancel_preview", pending?.id)}
              className="rounded-full border border-amber-300 bg-white px-4 py-2 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-50"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={actionLoading}
            onClick={() => void onConfirmAction("confirm_order", pending?.id)}
            className="flex-1 rounded-full bg-accent px-5 py-2.5 text-xs font-semibold text-white shadow-sm shadow-orange-500/20 transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {actionLoading
              ? "Placing order..."
              : `Confirm order (₹${preview.total})`}
          </button>
          <button
            type="button"
            disabled={actionLoading}
            onClick={() => void onConfirmAction("cancel_preview", pending?.id)}
            className="rounded-full border border-border-warm bg-background px-5 py-2.5 text-xs font-semibold text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-50"
          >
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}
