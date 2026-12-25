"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { OrderStatusBadge } from "@/components/OrderStatusBadge";
import type { OrderStatusValue } from "@/lib/order-status";
import type { PaginationMeta } from "@/types/commerce";
import type { OrderDto } from "@/types/order";

export function OrdersListClient() {
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [unauthenticated, setUnauthenticated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orders, setOrders] = useState<OrderDto[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta | null>(null);

  useEffect(() => {
    let active = true;

    async function loadOrders() {
      setLoading(true);
      setError(null);
      try {
        const res = await fetch(`/api/orders?page=${page}&limit=10`, {
          method: "GET",
          credentials: "same-origin",
          cache: "no-store",
        });

        if (res.status === 401) {
          if (active) {
            setUnauthenticated(true);
            setLoading(false);
          }
          return;
        }

        const payload = (await res.json()) as {
          orders?: OrderDto[];
          pagination?: PaginationMeta;
          error?: string;
        };

        if (!res.ok || !payload.orders) {
          if (active) {
            setError(payload.error || "Unable to load your orders.");
            setLoading(false);
          }
          return;
        }

        if (active) {
          setUnauthenticated(false);
          setOrders(payload.orders);
          setPagination(payload.pagination ?? null);
          setLoading(false);
        }
      } catch {
        if (active) {
          setError("Network error while loading orders.");
          setLoading(false);
        }
      }
    }

    void loadOrders();
    return () => {
      active = false;
    };
  }, [page]);

  if (loading) {
    return (
      <div className="rounded-3xl border border-border-warm bg-surface p-8 text-center text-sm text-stone-600">
        Loading your order history...
      </div>
    );
  }

  if (unauthenticated) {
    return (
      <div className="rounded-3xl border border-border-warm bg-surface p-8 text-center shadow-xl shadow-orange-950/5">
        <h1 className="text-2xl font-extrabold text-foreground">
          Sign in to view your orders
        </h1>
        <p className="mt-2 text-sm text-stone-600">
          Track live order progress and inspect past order receipts securely.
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

  if (error) {
    return (
      <div
        role="alert"
        className="rounded-2xl border border-red-200 bg-red-50 px-5 py-4 text-sm font-medium text-red-800"
      >
        {error}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-wider text-accent uppercase">
            Order History
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">
            Your Orders
          </h1>
        </div>
        {pagination && (
          <p className="text-sm text-stone-600">
            {pagination.total} total order{pagination.total === 1 ? "" : "s"}
          </p>
        )}
      </div>

      {orders.length === 0 ? (
        <div className="rounded-3xl border border-border-warm bg-surface p-10 text-center">
          <h2 className="text-lg font-bold text-foreground">No orders yet</h2>
          <p className="mt-2 text-sm text-stone-600">
            Once you place an order through Twiggy Genie, it will appear here with
            live status tracking.
          </p>
          <Link
            href="/"
            className="mt-6 inline-flex rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-accent-hover"
          >
            Back to Home
          </Link>
        </div>
      ) : (
        <div className="space-y-4">
          {orders.map((order) => {
            const itemSummary = order.items
              .map((item) => `${item.quantity}× ${item.dishName}`)
              .join(", ");

            return (
              <article
                key={order.id}
                className="rounded-3xl border border-border-warm bg-surface p-6 shadow-sm transition-shadow hover:shadow-md"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="font-mono text-xs text-stone-500">
                        #{order.id}
                      </span>
                      <OrderStatusBadge status={order.status as OrderStatusValue} />
                    </div>
                    <h2 className="mt-2 text-lg font-bold text-foreground">
                      {order.restaurant.name}
                    </h2>
                    <p className="text-xs text-stone-500">
                      {order.restaurant.cuisine} • {order.restaurant.city} •{" "}
                      {new Date(order.createdAt).toLocaleString()}
                    </p>
                  </div>

                  <div className="text-right">
                    <p className="text-lg font-extrabold text-foreground">
                      ₹{order.totalAmount}
                    </p>
                    <Link
                      href={`/orders/${order.id}`}
                      className="mt-2 inline-flex items-center gap-1 rounded-full bg-surface-muted px-4 py-1.5 text-xs font-semibold text-orange-900 transition-colors hover:bg-orange-200/70"
                    >
                      View details →
                    </Link>
                  </div>
                </div>

                <p className="mt-4 border-t border-border-warm pt-3 text-sm text-stone-600">
                  {itemSummary}
                </p>
              </article>
            );
          })}
        </div>
      )}

      {pagination && pagination.totalPages > 1 && (
        <div className="flex items-center justify-between pt-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="rounded-full border border-border-warm bg-surface px-4 py-2 text-sm font-semibold text-stone-700 transition-colors hover:border-orange-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Previous
          </button>
          <span className="text-sm text-stone-600">
            Page {pagination.page} of {pagination.totalPages}
          </span>
          <button
            type="button"
            disabled={page >= pagination.totalPages}
            onClick={() =>
              setPage((p) => Math.min(pagination.totalPages, p + 1))
            }
            className="rounded-full border border-border-warm bg-surface px-4 py-2 text-sm font-semibold text-stone-700 transition-colors hover:border-orange-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
