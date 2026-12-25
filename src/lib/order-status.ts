export type OrderStatusValue =
  | "PLACED"
  | "ACCEPTED"
  | "PREPARING"
  | "OUT_FOR_DELIVERY"
  | "DELIVERED"
  | "CANCELLED";

export const ORDER_PROGRESS_STEPS: readonly OrderStatusValue[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
] as const;

export const ORDER_STATUS_MESSAGES: Record<OrderStatusValue, string> = {
  PLACED: "Your order has been placed.",
  ACCEPTED: "Restaurant accepted your order.",
  PREPARING: "Your food is being prepared.",
  OUT_FOR_DELIVERY: "Your order is on the way.",
  DELIVERED: "Your order has been delivered.",
  CANCELLED: "Your order was cancelled.",
};

export const ORDER_STATUS_TRANSITIONS: Record<
  OrderStatusValue,
  readonly OrderStatusValue[]
> = {
  PLACED: ["ACCEPTED", "CANCELLED"],
  ACCEPTED: ["PREPARING", "CANCELLED"],
  PREPARING: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: [],
  CANCELLED: [],
};

const CANCELLABLE_STATUSES = new Set<OrderStatusValue>(["PLACED", "ACCEPTED"]);

export function isValidOrderStatusTransition(
  from: OrderStatusValue,
  to: OrderStatusValue,
): boolean {
  return ORDER_STATUS_TRANSITIONS[from].includes(to);
}

export function canCancelOrder(status: OrderStatusValue): boolean {
  return CANCELLABLE_STATUSES.has(status);
}

export function isTerminalOrderStatus(status: OrderStatusValue): boolean {
  return status === "DELIVERED" || status === "CANCELLED";
}
