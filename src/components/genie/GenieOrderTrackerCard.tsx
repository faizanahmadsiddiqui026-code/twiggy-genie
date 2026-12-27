"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import type { OrderStatus } from "@/generated/prisma/client";
import { ORDER_STATUS_MESSAGES } from "@/lib/order-status";

interface StatusHistoryEntry {
  id: string;
  previousStatus: OrderStatus | null;
  newStatus: OrderStatus;
  note: string | null;
  createdAt: string;
}

interface GenieOrderTrackerCardProps {
  orderId: string;
  initialStatus: OrderStatus;
  restaurantName?: string;
  totalAmount?: number;
  initialHistory?: StatusHistoryEntry[];
  etaMinutes?: number;
}

const PROGRESS_STEPS: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

function mergeHistory(
  existing: StatusHistoryEntry[],
  incoming: StatusHistoryEntry[],
): StatusHistoryEntry[] {
  const map = new Map<string, StatusHistoryEntry>();
  for (const item of existing) {
    map.set(item.newStatus, item);
  }
  for (const item of incoming) {
    map.set(item.newStatus, item);
  }
  return Array.from(map.values()).sort(
    (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
  );
}

export function GenieOrderTrackerCard({
  orderId,
  initialStatus,
  restaurantName,
  totalAmount,
  initialHistory = [],
  etaMinutes,
}: GenieOrderTrackerCardProps) {
  const [status, setStatus] = useState<OrderStatus>(initialStatus);
  const [history, setHistory] = useState<StatusHistoryEntry[]>(initialHistory);
  const [connectionState, setConnectionState] = useState<
    "live" | "polling" | "closed"
  >("live");

  useEffect(() => {
    if (status === "DELIVERED" || status === "CANCELLED") {
      return;
    }

    let stopped = false;
    let eventSource: EventSource | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let backoffMs = 1500;

    async function fetchOrderSnapshot() {
      try {
        const res = await fetch(`/api/orders/${orderId}`, {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (!res.ok) return;
        const data = (await res.json()) as {
          order?: {
            status: OrderStatus;
            statusHistory?: StatusHistoryEntry[];
          };
        };
        if (stopped || !data.order) return;
        setStatus(data.order.status);
        if (Array.isArray(data.order.statusHistory)) {
          setHistory((prev) =>
            mergeHistory(prev, data.order!.statusHistory ?? []),
          );
        }
        if (
          data.order.status === "DELIVERED" ||
          data.order.status === "CANCELLED"
        ) {
          setConnectionState("closed");
          eventSource?.close();
        }
      } catch {
        // Ignore transient network poll failures
      }
    }

    function startPollingFallback() {
      if (pollTimer || stopped) return;
      setConnectionState("polling");
      void fetchOrderSnapshot();
      pollTimer = setInterval(() => {
        void fetchOrderSnapshot();
      }, 6000);
    }

    function connectSse() {
      if (stopped || typeof EventSource === "undefined") {
        startPollingFallback();
        return;
      }

      eventSource = new EventSource(`/api/orders/${orderId}/events`, {
        withCredentials: true,
      });

      eventSource.addEventListener("status", (evt) => {
        try {
          const payload = JSON.parse((evt as MessageEvent<string>).data) as {
            status?: OrderStatus;
            statusHistory?: StatusHistoryEntry[];
          };
          if (payload.status) {
            setStatus(payload.status);
          }
          if (Array.isArray(payload.statusHistory)) {
            setHistory((prev) =>
              mergeHistory(prev, payload.statusHistory ?? []),
            );
          }
          setConnectionState("live");
          backoffMs = 1500;
          if (
            payload.status === "DELIVERED" ||
            payload.status === "CANCELLED"
          ) {
            setConnectionState("closed");
            eventSource?.close();
          }
        } catch {
          // Ignore malformed event data
        }
      });

      eventSource.onerror = () => {
        eventSource?.close();
        eventSource = null;
        if (stopped) return;
        startPollingFallback();
        reconnectTimer = setTimeout(() => {
          backoffMs = Math.min(backoffMs * 2, 15000);
          connectSse();
        }, backoffMs);
      };
    }

    connectSse();

    return () => {
      stopped = true;
      eventSource?.close();
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [orderId, status]);

  const activeIdx = PROGRESS_STEPS.indexOf(status);

  return (
    <section className="rounded-3xl border border-border-warm bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold tracking-wider text-accent uppercase">
            Live Order Tracking
          </p>
          <h4 className="mt-0.5 text-sm font-extrabold text-foreground">
            {restaurantName ? `${restaurantName} • ` : ""}Order{" "}
            <span className="font-mono text-xs">{orderId}</span>
          </h4>
          <p className="mt-1 text-xs text-stone-600">
            {ORDER_STATUS_MESSAGES[status]}
          </p>
        </div>

        <div className="flex flex-col items-end gap-1">
          <OrderStatusBadge status={status} />
          <span className="text-[10px] text-stone-400">
            {connectionState === "live"
              ? "Live updates connected"
              : connectionState === "polling"
                ? "Auto-refreshing"
                : "Completed"}
          </span>
        </div>
      </div>

      {status !== "CANCELLED" ? (
        <div className="mt-4 grid grid-cols-5 gap-1.5">
          {PROGRESS_STEPS.map((step, index) => {
            const reached = activeIdx >= index;
            return (
              <div key={step} className="space-y-1">
                <div
                  className={`h-1.5 rounded-full ${
                    reached ? "bg-accent" : "bg-stone-200"
                  }`}
                />
                <p className="truncate text-[10px] font-medium text-stone-500">
                  {step.replace(/_/g, " ")}
                </p>
              </div>
            );
          })}
        </div>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-border-warm pt-3 text-xs">
        <div className="flex flex-wrap gap-3 text-stone-600">
          {totalAmount != null ? <span>Total: ₹{totalAmount}</span> : null}
          {etaMinutes != null ? <span>ETA: {etaMinutes} mins</span> : null}
        </div>
        <Link
          href={`/orders/${orderId}`}
          className="font-semibold text-accent hover:underline"
        >
          View full order details →
        </Link>
      </div>

      {history.length > 0 ? (
        <ul className="mt-3 space-y-1 border-t border-border-warm pt-2.5 text-[11px] text-stone-500">
          {history.map((entry) => (
            <li key={entry.id} className="flex items-center justify-between gap-2">
              <span>{entry.newStatus.replace(/_/g, " ")}</span>
              <span>
                {new Date(entry.createdAt).toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
