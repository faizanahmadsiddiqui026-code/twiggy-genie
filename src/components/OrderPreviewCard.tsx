"use client";

import { useState } from "react";
import type { OrderPreviewDto } from "@/types/order";

interface OrderPreviewCardProps {
  preview: OrderPreviewDto;
  onAcknowledgeHighValue?: (confirmationId: string) => Promise<void> | void;
  onPlaceOrder?: (confirmationId: string) => Promise<void> | void;
  acknowledging?: boolean;
  placing?: boolean;
  highValueAcknowledged?: boolean;
}

export function OrderPreviewCard({
  preview,
  onAcknowledgeHighValue,
  onPlaceOrder,
  acknowledging = false,
  placing = false,
  highValueAcknowledged = false,
}: OrderPreviewCardProps) {
  const [ackChecked, setAckChecked] = useState(false);

  const needsAcknowledgement =
    preview.requiresHighValueAcknowledgement && !highValueAcknowledged;

  const etaSummary = preview.deliveryEta.available
    ? `${preview.deliveryEta.etaMinutes} mins (${preview.deliveryEta.distanceKm} km)`
    : preview.deliveryEta.reason;

  const expiresLabel = new Date(preview.confirmationExpiresAt).toLocaleTimeString(
    [],
    {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    },
  );

  return (
    <section className="rounded-3xl border border-border-warm bg-surface p-6 shadow-xl shadow-orange-950/5 sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-warm pb-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-accent uppercase">
            Order Preview
          </p>
          <h2 className="mt-1 text-xl font-extrabold text-foreground">
            {preview.restaurant.name}
          </h2>
          <p className="mt-0.5 text-sm text-stone-600">
            {preview.restaurant.cuisine} • {preview.restaurant.city}
          </p>
        </div>
        <span className="rounded-full bg-surface-muted px-3 py-1 font-mono text-xs font-medium text-orange-800">
          Expires {expiresLabel}
        </span>
      </div>

      <ul className="mt-5 divide-y divide-border-warm">
        {preview.items.map((item) => (
          <li
            key={item.dishId}
            className="flex items-center justify-between gap-4 py-3 text-sm"
          >
            <div>
              <p className="font-semibold text-foreground">{item.dishName}</p>
              <p className="text-xs text-stone-500">
                Qty {item.quantity} × ₹{item.unitPrice}
              </p>
            </div>
            <span className="font-semibold text-foreground">
              ₹{item.lineTotal}
            </span>
          </li>
        ))}
      </ul>

      <dl className="mt-5 space-y-2 border-t border-border-warm pt-4 text-sm">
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
        <div className="flex justify-between border-t border-border-warm pt-3 text-base font-bold text-foreground">
          <dt>Final total</dt>
          <dd>₹{preview.totalAmount}</dd>
        </div>
      </dl>

      <div className="mt-5 rounded-2xl border border-border-warm bg-background p-4 text-xs text-stone-600">
        <p className="font-semibold text-foreground">Confirmation Security</p>
        <p className="mt-1">
          Delivery to: <span className="font-medium">{preview.deliveryAddress}</span>
        </p>
        <p className="mt-1 font-mono text-[11px] text-stone-500">
          Token prefix: {preview.confirmationId.slice(0, 14)}…
        </p>
      </div>

      {needsAcknowledgement ? (
        <div className="mt-5 space-y-4 rounded-2xl border border-amber-300 bg-amber-50 p-4">
          <p className="text-sm font-bold text-amber-900">
            High-Value Order Confirmation Required (&gt; ₹
            {preview.highValueThreshold})
          </p>
          <p className="text-xs leading-relaxed text-amber-800">
            This order totals ₹{preview.totalAmount}. Please explicitly
            acknowledge the total amount before a final placeable confirmation
            can be issued.
          </p>
          <label className="flex items-start gap-2.5 text-xs font-medium text-amber-950">
            <input
              type="checkbox"
              checked={ackChecked}
              onChange={(e) => setAckChecked(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-accent"
            />
            <span>
              I confirm that I want to proceed with this ₹{preview.totalAmount}{" "}
              order.
            </span>
          </label>
          <button
            type="button"
            disabled={!ackChecked || acknowledging || !onAcknowledgeHighValue}
            onClick={() => onAcknowledgeHighValue?.(preview.confirmationId)}
            className="w-full rounded-full bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-amber-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {acknowledging
              ? "Recording acknowledgement..."
              : "Acknowledge High-Value Order"}
          </button>
        </div>
      ) : (
        <button
          type="button"
          disabled={placing || !onPlaceOrder}
          onClick={() => onPlaceOrder?.(preview.confirmationId)}
          className="mt-6 w-full rounded-full bg-accent px-6 py-3 text-sm font-semibold text-white shadow-md shadow-orange-500/20 transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-60"
        >
          {placing ? "Placing order..." : `Place Order (₹${preview.totalAmount})`}
        </button>
      )}
    </section>
  );
}
