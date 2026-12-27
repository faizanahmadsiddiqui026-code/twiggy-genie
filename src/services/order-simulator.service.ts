import type { OrderStatus, Prisma } from "@/generated/prisma/client";
import { getServerEnv } from "@/lib/env";
import {
  isTerminalOrderStatus,
  isValidOrderStatusTransition,
  ORDER_STATUS_MESSAGES,
} from "@/lib/order-status";
import { prisma } from "@/lib/prisma";
import type {
  OrderSimulationSummaryDto,
  OrderSimulationTransitionDto,
} from "@/types/order";

const NEXT_STATUS_MAP: Partial<Record<OrderStatus, OrderStatus>> = {
  PLACED: "ACCEPTED",
  ACCEPTED: "PREPARING",
  PREPARING: "OUT_FOR_DELIVERY",
  OUT_FOR_DELIVERY: "DELIVERED",
};

const ACTIVE_SIMULATION_STATUSES: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
];

export function getNextOrderStatus(
  currentStatus: OrderStatus,
): OrderStatus | null {
  return NEXT_STATUS_MAP[currentStatus] ?? null;
}

/**
 * Returns the configured simulation delay (in milliseconds) before an order
 * in `status` becomes eligible to transition to its next status.
 */
export function getStatusTransitionDelay(status: OrderStatus): number | null {
  const env = getServerEnv();
  switch (status) {
    case "PLACED":
      return env.SIMULATOR_DELAY_PLACED_SEC * 1000;
    case "ACCEPTED":
      return env.SIMULATOR_DELAY_ACCEPTED_SEC * 1000;
    case "PREPARING":
      return env.SIMULATOR_DELAY_PREPARING_SEC * 1000;
    case "OUT_FOR_DELIVERY":
      return env.SIMULATOR_DELAY_OUT_FOR_DELIVERY_SEC * 1000;
    case "DELIVERED":
    case "CANCELLED":
      return null;
  }
}

export function isOrderReadyForNextTransition(
  status: OrderStatus,
  statusChangedAt: Date,
  now = new Date(),
): boolean {
  if (isTerminalOrderStatus(status)) {
    return false;
  }
  const delayMs = getStatusTransitionDelay(status);
  if (delayMs === null) {
    return false;
  }
  return now.getTime() - statusChangedAt.getTime() >= delayMs;
}

async function ensureInitialPlacedHistory(
  tx: Prisma.TransactionClient,
  order: {
    id: string;
    status: OrderStatus;
    createdAt: Date;
    statusHistory: Array<{ id: string }>;
  },
): Promise<void> {
  if (order.statusHistory.length === 0 && order.status === "PLACED") {
    await tx.orderStatusHistory.createMany({
      data: [
        {
          orderId: order.id,
          previousStatus: null,
          newStatus: "PLACED",
          note: ORDER_STATUS_MESSAGES.PLACED,
          createdAt: order.createdAt,
        },
      ],
      skipDuplicates: true,
    });
  }
}

/**
 * Advances an order across all lifecycle stages whose configured timestamp
 * delays have elapsed by `now`, allowing order tracking (`track_order`,
 * `/api/orders/[id]`, and SSE) to stay up to date even when the cron runs daily.
 */
export async function syncOrderLifecycleByTimestamps(
  orderId: string,
  options?: { now?: Date },
): Promise<boolean> {
  const now = options?.now ?? new Date();

  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`
        SELECT id
        FROM "Order"
        WHERE id = ${orderId}
        FOR UPDATE
      `;

      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          statusHistory: {
            orderBy: { createdAt: "asc" },
          },
        },
      });

      if (!order || isTerminalOrderStatus(order.status)) {
        return false;
      }

      await ensureInitialPlacedHistory(tx, order);

      let currentStatus = order.status;
      let cursorMs = order.statusChangedAt.getTime();
      const transitions: Array<{
        orderId: string;
        previousStatus: OrderStatus;
        newStatus: OrderStatus;
        note: string;
        createdAt: Date;
      }> = [];

      while (!isTerminalOrderStatus(currentStatus)) {
        const delayMs = getStatusTransitionDelay(currentStatus);
        const nextStatus = getNextOrderStatus(currentStatus);
        if (
          delayMs === null ||
          !nextStatus ||
          !isValidOrderStatusTransition(currentStatus, nextStatus)
        ) {
          break;
        }

        const transitionAtMs = cursorMs + delayMs;
        if (now.getTime() < transitionAtMs) {
          break;
        }

        transitions.push({
          orderId: order.id,
          previousStatus: currentStatus,
          newStatus: nextStatus,
          note: ORDER_STATUS_MESSAGES[nextStatus],
          createdAt: new Date(transitionAtMs),
        });

        currentStatus = nextStatus;
        cursorMs = transitionAtMs;
      }

      if (transitions.length === 0) {
        return false;
      }

      const updated = await tx.order.updateMany({
        where: {
          id: order.id,
          status: order.status,
        },
        data: {
          status: currentStatus,
          statusChangedAt: new Date(cursorMs),
        },
      });

      if (updated.count !== 1) {
        return false;
      }

      await tx.orderStatusHistory.createMany({
        data: transitions,
        skipDuplicates: true,
      });

      return true;
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export type SingleOrderSimulationOutcome =
  | {
      status: "advanced";
      transition: OrderSimulationTransitionDto;
    }
  | {
      status: "skipped";
      reason:
        | "not_found"
        | "terminal_status"
        | "not_eligible_yet"
        | "invalid_transition"
        | "concurrent_modification";
    };

export async function processSingleOrder(
  orderId: string,
  options?: { now?: Date; force?: boolean },
): Promise<SingleOrderSimulationOutcome> {
  const now = options?.now ?? new Date();

  return prisma.$transaction(
    async (tx) => {
      // Lock the order row so concurrent simulator executions never double-transition it
      await tx.$queryRaw`
        SELECT id
        FROM "Order"
        WHERE id = ${orderId}
        FOR UPDATE
      `;

      const order = await tx.order.findUnique({
        where: { id: orderId },
        include: {
          statusHistory: {
            orderBy: { createdAt: "asc" },
          },
        },
      });

      if (!order) {
        return { status: "skipped", reason: "not_found" };
      }

      if (isTerminalOrderStatus(order.status)) {
        return { status: "skipped", reason: "terminal_status" };
      }

      // Backfill initial PLACED entry safely if missing
      await ensureInitialPlacedHistory(tx, order);

      const nextStatus = getNextOrderStatus(order.status);
      if (!nextStatus || !isValidOrderStatusTransition(order.status, nextStatus)) {
        return { status: "skipped", reason: "invalid_transition" };
      }

      const delayMs = getStatusTransitionDelay(order.status);
      if (delayMs === null) {
        return { status: "skipped", reason: "terminal_status" };
      }

      const elapsedMs = now.getTime() - order.statusChangedAt.getTime();
      if (!options?.force && elapsedMs < delayMs) {
        return { status: "skipped", reason: "not_eligible_yet" };
      }

      const updated = await tx.order.updateMany({
        where: {
          id: order.id,
          status: order.status,
        },
        data: {
          status: nextStatus,
          statusChangedAt: now,
        },
      });

      if (updated.count !== 1) {
        return { status: "skipped", reason: "concurrent_modification" };
      }

      await tx.orderStatusHistory.create({
        data: {
          orderId: order.id,
          previousStatus: order.status,
          newStatus: nextStatus,
          note: ORDER_STATUS_MESSAGES[nextStatus],
          createdAt: now,
        },
      });

      return {
        status: "advanced",
        transition: {
          orderId: order.id,
          previousStatus: order.status,
          newStatus: nextStatus,
        },
      };
    },
    { maxWait: 10000, timeout: 30000 },
  );
}

export async function processOrderSimulation(options?: {
  limit?: number;
  now?: Date;
  force?: boolean;
}): Promise<OrderSimulationSummaryDto> {
  const batchLimit = Math.min(100, Math.max(1, options?.limit ?? 25));
  const now = options?.now ?? new Date();

  const candidates = await prisma.order.findMany({
    where: {
      status: { in: ACTIVE_SIMULATION_STATUSES },
    },
    select: { id: true },
    orderBy: { statusChangedAt: "asc" },
    take: batchLimit,
  });

  let ordersAdvanced = 0;
  let ordersSkipped = 0;
  const errors: { orderId: string; error: string }[] = [];
  const advanced: OrderSimulationTransitionDto[] = [];

  for (const candidate of candidates) {
    try {
      const outcome = await processSingleOrder(candidate.id, {
        now,
        force: options?.force,
      });
      if (outcome.status === "advanced") {
        ordersAdvanced += 1;
        advanced.push(outcome.transition);
      } else {
        ordersSkipped += 1;
      }
    } catch (error: unknown) {
      errors.push({
        orderId: candidate.id,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }

  return {
    ordersChecked: candidates.length,
    ordersAdvanced,
    ordersSkipped,
    errors,
    advanced,
  };
}
