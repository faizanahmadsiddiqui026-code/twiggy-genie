import type { OrderStatusValue } from "@/lib/order-status";

const STATUS_STYLES: Record<OrderStatusValue, string> = {
  PLACED: "border-orange-200 bg-orange-50 text-orange-800",
  ACCEPTED: "border-amber-200 bg-amber-50 text-amber-800",
  PREPARING: "border-sky-200 bg-sky-50 text-sky-800",
  OUT_FOR_DELIVERY: "border-indigo-200 bg-indigo-50 text-indigo-800",
  DELIVERED: "border-emerald-200 bg-emerald-50 text-emerald-800",
  CANCELLED: "border-red-200 bg-red-50 text-red-800",
};

const STATUS_LABELS: Record<OrderStatusValue, string> = {
  PLACED: "Placed",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export function OrderStatusBadge({ status }: { status: OrderStatusValue }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold ${STATUS_STYLES[status]}`}
    >
      {STATUS_LABELS[status]}
    </span>
  );
}
