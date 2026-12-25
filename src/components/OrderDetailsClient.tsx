"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import { fetchWithCsrf } from "@/lib/client/csrf";
import {
  canCancelOrder,
  isTerminalOrderStatus,
  ORDER_PROGRESS_STEPS,
  ORDER_STATUS_MESSAGES,
  type OrderStatusValue,
} from "@/lib/order-status";
import type { OrderDto, OrderStatusHistoryDto } from "@/types/order";

interface OrderDetailsClientProps {
  orderId: string;
}

const STEP_LABELS: Record<OrderStatusValue, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for Delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

function mergeHistoryEntries(
  existing: OrderStatusHistoryDto[],
  incoming: OrderStatusHistoryDto[],
): OrderStatusHistoryDto[] {
  const byKey = new Map<string, OrderStatusHistoryDto>();
  for (const item of existing) {
    byKey.set(item.newStatus, item);
  }
  for (const item of incoming) {
    if (!byKey.has(item.newStatus)) {
      byKey.set(item.newStatus, item);
    }
  }
  return [...byKey.values()].sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

export function OrderDetailsClient({ orderId }: OrderDetailsClientProps) {
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [order, setOrder] = useState<OrderDto | null>(null);
  const [liveState, setLiveState] = useState<
    "connecting" | "live" | "polling" | "closed"
  >("connecting");
  const [cancelling, setCancelling] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [advancingDev, setAdvancingDev] = useState(false);

  const eventSourceRef = useRef<EventSource | null>(null);
  const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fallbackIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    let cancelled = false;
    let backoffMs = 2000;

    async function fetchOrderSnapshot(): Promise<OrderDto | null> {
      const res = await fetch(`/api/orders/${encodeURIComponent(orderId)}`, {
        method: "GET",
        credentials: "same-origin",
        cache: "no-store",
      });

      if (cancelled) {
        return null;
      }

      if (res.status === 401) {
        setUnauthenticated(true);
        setLoading(false);
        return null;
      }

      const payload = (await res.json()) as { order?: OrderDto; error?: string };
      if (cancelled) {
        return null;
      }

      if (!res.ok || !payload.order) {
        setError(payload.error || "Order not found.");
        setLoading(false);
        return null;
      }

      setUnauthenticated(false);
      setError(null);
      setOrder(payload.order);
      setLoading(false);
      return payload.order;
    }

    const clearTimers = () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
        reconnectTimeoutRef.current = null;
      }
      if (fallbackIntervalRef.current) {
        clearInterval(fallbackIntervalRef.current);
        fallbackIntervalRef.current = null;
      }
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
    };

    const startFallbackPolling = () => {
      if (fallbackIntervalRef.current || cancelled) {
        return;
      }
      setLiveState("polling");
      fallbackIntervalRef.current = setInterval(() => {
        void fetchOrderSnapshot().then((latest) => {
          if (latest && isTerminalOrderStatus(latest.status)) {
            clearTimers();
            setLiveState("closed");
          }
        });
      }, 5000);
    };

    const connectSse = () => {
      if (cancelled) {
        return;
      }
      if (typeof EventSource === "undefined") {
        startFallbackPolling();
        return;
      }

      setLiveState("connecting");
      const source = new EventSource(
        `/api/orders/${encodeURIComponent(orderId)}/events`,
        { withCredentials: true },
      );
      eventSourceRef.current = source;

      source.onopen = () => {
        if (cancelled) return;
        backoffMs = 2000;
        if (fallbackIntervalRef.current) {
          clearInterval(fallbackIntervalRef.current);
          fallbackIntervalRef.current = null;
        }
        setLiveState("live");
      };

      source.addEventListener("status", (event) => {
        if (cancelled) return;
        try {
          const data = JSON.parse((event as MessageEvent<string>).data) as {
            status: OrderStatusValue;
            statusChangedAt: string;
            updatedAt: string;
            statusHistory?: OrderStatusHistoryDto[];
          };

          setOrder((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              status: data.status,
              statusChangedAt: data.statusChangedAt,
              updatedAt: data.updatedAt,
              statusHistory: data.statusHistory
                ? mergeHistoryEntries(prev.statusHistory, data.statusHistory)
                : prev.statusHistory,
            };
          });

          if (isTerminalOrderStatus(data.status)) {
            clearTimers();
            setLiveState("closed");
          }
        } catch {
          // ignore malformed event payload
        }
      });

      source.addEventListener("history", (event) => {
        if (cancelled) return;
        try {
          const entry = JSON.parse(
            (event as MessageEvent<string>).data,
          ) as OrderStatusHistoryDto;

          setOrder((prev) => {
            if (!prev) return prev;
            return {
              ...prev,
              statusHistory: mergeHistoryEntries(prev.statusHistory, [entry]),
            };
          });
        } catch {
          // ignore malformed event payload
        }
      });

      source.onerror = () => {
        if (cancelled) return;
        source.close();
        eventSourceRef.current = null;
        startFallbackPolling();

        const delay = backoffMs;
        backoffMs = Math.min(15000, backoffMs * 2);
        reconnectTimeoutRef.current = setTimeout(() => {
          connectSse();
        }, delay);
      };
    };

    void fetchOrderSnapshot().then((loaded) => {
      if (cancelled || !loaded) {
        return;
      }
      if (isTerminalOrderStatus(loaded.status)) {
        setLiveState("closed");
        return;
      }
      connectSse();
    });

    return () => {
      cancelled = true;
      clearTimers();
    };
  }, [orderId]);

  async function handleCancelOrder() {
    if (!order) return;
    setCancelling(true);
    setActionError(null);
    try {
      const res = await fetchWithCsrf(
        `/api/orders/${encodeURIComponent(order.id)}/cancel`,
        { method: "POST" },
      );
      const payload = (await res.json()) as {
        order?: OrderDto;
        error?: string;
      };
      if (!res.ok || !payload.order) {
        setActionError(payload.error || "Unable to cancel this order.");
        return;
      }
      setOrder(payload.order);
      if (isTerminalOrderStatus(payload.order.status)) {
        eventSourceRef.current?.close();
        setLiveState("closed");
      }
    } catch {
      setActionError("Network error while cancelling order.");
    } finally {
      setCancelling(false);
    }
  }

  async function handleDevAdvance() {
    if (!order) return;
    setAdvancingDev(true);
    setActionError(null);
    try {
      const res = await fetchWithCsrf(
        `/api/orders/${encodeURIComponent(order.id)}/simulate`,
        { method: "POST" },
      );
      const payload = (await res.json()) as {
        order?: OrderDto;
        error?: string;
      };
      if (!res.ok || !payload.order) {
        setActionError(payload.error || "Unable to advance status.");
        return;
      }
      setOrder(payload.order);
    } catch {
      setActionError("Network error while simulating transition.");
    } finally {
      setAdvancingDev(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-3xl border border-border-warm bg-surface p-8 text-center text-sm text-stone-600">
        Loading order tracking details...
      </div>
    );
  }

  if (unauthenticated) {
    return (
      <div className="rounded-3xl border border-border-warm bg-surface p-8 text-center shadow-xl shadow-orange-950/5">
        <h1 className="text-2xl font-extrabold text-foreground">
          Sign in to track this order
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          Order details and live tracking events are only accessible to the
          authenticated customer.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Link
            href="/login"
            className="rounded-full bg-accent px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
          >
            Sign In
          </Link>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="space-y-4">
        <div
          role="alert"
          className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-800"
        >
          {error || "Order not found."}
        </div>
        <Link
          href="/orders"
          className="inline-flex text-sm font-semibold text-accent hover:underline"
        >
          ← Back to Your Orders
        </Link>
      </div>
    );
  }

  const currentStepIndex = ORDER_PROGRESS_STEPS.indexOf(
    order.status as OrderStatusValue,
  );
  const etaSummary = order.deliveryEta.available
    ? `${order.deliveryEta.etaMinutes} mins (${order.deliveryEta.distanceKm} km)`
    : order.deliveryEta.reason;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <Link
          href="/orders"
          className="text-sm font-semibold text-stone-600 transition-colors hover:text-foreground"
        >
          ← Back to Orders
        </Link>

        <div className="flex items-center gap-2 text-xs font-medium text-stone-600">
          <span
            className={`h-2 w-2 rounded-full ${
              liveState === "live"
                ? "bg-emerald-500"
                : liveState === "polling"
                  ? "bg-amber-500"
                  : liveState === "connecting"
                    ? "bg-orange-400"
                    : "bg-stone-400"
            }`}
            aria-hidden="true"
          />
          {liveState === "live"
            ? "Live updates connected"
            : liveState === "polling"
              ? "Reconnecting (polling fallback active)"
              : liveState === "connecting"
                ? "Connecting live stream..."
                : "Order completed"}
        </div>
      </div>

      {/* Status Header & Progress Tracker */}
      <section className="rounded-3xl border border-border-warm bg-surface p-6 shadow-xl shadow-orange-950/5 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border-warm pb-5">
          <div>
            <p className="font-mono text-xs text-stone-500">Order #{order.id}</p>
            <h1 className="mt-1 text-2xl font-extrabold text-foreground">
              {ORDER_STATUS_MESSAGES[order.status as OrderStatusValue]}
            </h1>
            <p className="mt-1 text-sm text-stone-600">
              {order.restaurant.name} • {order.restaurant.cuisine} •{" "}
              {order.restaurant.city}
            </p>
          </div>

          <OrderStatusBadge status={order.status as OrderStatusValue} />
        </div>

        {order.status === "CANCELLED" ? (
          <div className="mt-6 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
            <p className="font-bold">Order Cancelled</p>
            <p className="mt-1 text-xs text-red-800">
              {ORDER_STATUS_MESSAGES.CANCELLED} No further status updates will
              occur.
            </p>
          </div>
        ) : (
          <ol className="mt-6 grid gap-3 sm:grid-cols-5">
            {ORDER_PROGRESS_STEPS.map((step, index) => {
              const reached = currentStepIndex >= index;
              const isCurrent = currentStepIndex === index;
              return (
                <li
                  key={step}
                  className={`rounded-2xl border p-3.5 transition-colors ${
                    isCurrent
                      ? "border-accent bg-surface-muted"
                      : reached
                        ? "border-emerald-200 bg-emerald-50/70"
                        : "border-border-warm bg-background"
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span
                      className={
                        isCurrent
                          ? "text-accent"
                          : reached
                            ? "text-emerald-700"
                            : "text-stone-400"
                      }
                    >
                      0{index + 1}
                    </span>
                    {reached && (
                      <span
                        className={
                          isCurrent ? "text-accent" : "text-emerald-600"
                        }
                        aria-hidden="true"
                      >
                        ✓
                      </span>
                    )}
                  </div>
                  <p
                    className={`mt-2 text-xs font-semibold ${
                      reached ? "text-foreground" : "text-stone-400"
                    }`}
                  >
                    {STEP_LABELS[step]}
                  </p>
                </li>
              );
            })}
          </ol>
        )}

        {actionError && (
          <div
            role="alert"
            className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800"
          >
            {actionError}
          </div>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-stone-500">
            Placed on {new Date(order.createdAt).toLocaleString()}
          </div>

          <div className="flex flex-wrap gap-3">
            {process.env.NODE_ENV === "development" &&
              !isTerminalOrderStatus(order.status) && (
                <button
                  type="button"
                  disabled={advancingDev}
                  onClick={handleDevAdvance}
                  className="rounded-full border border-border-warm bg-surface-muted px-4 py-2 text-xs font-semibold text-orange-900 transition-colors hover:border-orange-300 disabled:opacity-50"
                >
                  {advancingDev ? "Advancing..." : "Advance Status (Dev)"}
                </button>
              )}

            {canCancelOrder(order.status) && (
              <button
                type="button"
                disabled={cancelling}
                onClick={handleCancelOrder}
                className="rounded-full border border-red-200 bg-red-50 px-5 py-2 text-xs font-semibold text-red-700 transition-colors hover:bg-red-100 disabled:opacity-50"
              >
                {cancelling ? "Cancelling..." : "Cancel Order"}
              </button>
            )}
          </div>
        </div>
      </section>

      {/* Items & Delivery Details */}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="rounded-3xl border border-border-warm bg-surface p-6">
          <h2 className="text-base font-bold text-foreground">Order Summary</h2>
          <ul className="mt-4 divide-y divide-border-warm">
            {order.items.map((item) => (
              <li
                key={item.id}
                className="flex items-center justify-between gap-4 py-2.5 text-sm"
              >
                <div>
                  <p className="font-semibold text-foreground">{item.dishName}</p>
                  <p className="text-xs text-stone-500">
                    Qty {item.quantity} × ₹{item.priceSnapshot}
                  </p>
                </div>
                <span className="font-semibold text-foreground">
                  ₹{item.lineTotal}
                </span>
              </li>
            ))}
          </ul>

          <dl className="mt-4 space-y-2 border-t border-border-warm pt-3 text-sm">
            <div className="flex justify-between text-stone-600">
              <dt>Subtotal</dt>
              <dd>₹{order.subtotal}</dd>
            </div>
            <div className="flex justify-between text-stone-600">
              <dt>Delivery charge</dt>
              <dd>₹{order.deliveryCharge}</dd>
            </div>
            <div className="flex justify-between border-t border-border-warm pt-2 font-bold text-foreground">
              <dt>Total paid</dt>
              <dd>₹{order.totalAmount}</dd>
            </div>
          </dl>
        </section>

        <section className="space-y-4 rounded-3xl border border-border-warm bg-surface p-6">
          <div>
            <h2 className="text-base font-bold text-foreground">
              Delivery Information
            </h2>
            <p className="mt-2 text-sm text-stone-600">
              <span className="font-semibold text-foreground">Address:</span>{" "}
              {order.deliveryAddress}
            </p>
            <p className="mt-1.5 text-sm text-stone-600">
              <span className="font-semibold text-foreground">
                Estimated delivery:
              </span>{" "}
              {etaSummary}
            </p>
          </div>

          <div className="border-t border-border-warm pt-4">
            <h3 className="text-sm font-bold text-foreground">Status History</h3>
            <ul className="mt-3 space-y-3">
              {order.statusHistory.map((entry) => (
                <li key={entry.id} className="flex items-start justify-between gap-3 text-xs">
                  <div>
                    <p className="font-semibold text-foreground">
                      {STEP_LABELS[entry.newStatus as OrderStatusValue]}
                    </p>
                    {entry.note && (
                      <p className="mt-0.5 text-stone-600">{entry.note}</p>
                    )}
                  </div>
                  <time className="shrink-0 text-stone-400">
                    {new Date(entry.createdAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                      second: "2-digit",
                    })}
                  </time>
                </li>
              ))}
            </ul>
          </div>
        </section>
      </div>
    </div>
  );
}
