import { createHash, randomBytes } from "node:crypto";
import type { OrderConfirmation, Prisma } from "@/generated/prisma/client";
import { getServerEnv } from "@/lib/env";
import { HttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";

export const HIGH_VALUE_ORDER_THRESHOLD = 2000;
const CONFIRMATION_PREFIX = "tg_conf_";

export interface SnapshotItemInput {
  dishId: string;
  quantity: number;
  unitPrice: number;
}

export interface CartSnapshotInput {
  userId: string;
  cartId: string;
  restaurantId: string;
  items: SnapshotItemInput[];
  subtotal: number;
  deliveryCharge: number;
  totalAmount: number;
}

export function generateRawConfirmationId(): string {
  return `${CONFIRMATION_PREFIX}${randomBytes(32).toString("base64url")}`;
}

export function hashConfirmationId(rawConfirmationId: string): string {
  return createHash("sha256")
    .update(rawConfirmationId.trim(), "utf8")
    .digest("hex");
}

export function getConfirmationExpiryDate(): Date {
  const { ORDER_CONFIRMATION_TTL_SECONDS } = getServerEnv();
  return new Date(Date.now() + ORDER_CONFIRMATION_TTL_SECONDS * 1000);
}

export function computeCartSnapshotHash(input: CartSnapshotInput): string {
  const sortedItems = [...input.items]
    .sort((a, b) => a.dishId.localeCompare(b.dishId))
    .map((item) => ({
      dishId: item.dishId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    }));

  const canonical = JSON.stringify({
    userId: input.userId,
    cartId: input.cartId,
    restaurantId: input.restaurantId,
    items: sortedItems,
    subtotal: input.subtotal,
    deliveryCharge: input.deliveryCharge,
    totalAmount: input.totalAmount,
  });

  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export async function invalidateCartConfirmations(
  cartId: string,
  db: Prisma.TransactionClient | typeof prisma = prisma,
): Promise<number> {
  const now = new Date();
  const [result] = await Promise.all([
    db.orderConfirmation.updateMany({
      where: {
        cartId,
        consumedAt: null,
        invalidatedAt: null,
      },
      data: {
        invalidatedAt: now,
      },
    }),
    db.geniePendingCheckout.updateMany({
      where: {
        cartId,
        status: {
          in: ["PENDING_CONFIRMATION", "HIGH_VALUE_ACK_REQUIRED"],
        },
        invalidatedAt: null,
      },
      data: {
        status: "INVALIDATED",
        invalidatedAt: now,
      },
    }),
  ]);
  return result.count;
}

export async function createPreviewConfirmationRecord(
  tx: Prisma.TransactionClient,
  params: {
    userId: string;
    cartId: string;
    cartSnapshotHash: string;
    subtotal: number;
    deliveryCharge: number;
    totalAmount: number;
  },
): Promise<{
  rawConfirmationId: string;
  expiresAt: Date;
  requiresHighValueAcknowledgement: boolean;
}> {
  await invalidateCartConfirmations(params.cartId, tx);

  const rawConfirmationId = generateRawConfirmationId();
  const hashedId = hashConfirmationId(rawConfirmationId);
  const expiresAt = getConfirmationExpiryDate();
  const requiresHighValueAcknowledgement =
    params.totalAmount > HIGH_VALUE_ORDER_THRESHOLD;

  await tx.orderConfirmation.create({
    data: {
      confirmationId: hashedId,
      userId: params.userId,
      cartId: params.cartId,
      cartSnapshotHash: params.cartSnapshotHash,
      subtotal: params.subtotal,
      deliveryCharge: params.deliveryCharge,
      totalAmount: params.totalAmount,
      requiresHighValueAck: requiresHighValueAcknowledgement,
      highValueAckAt: null,
      isPlaceable: !requiresHighValueAcknowledgement,
      expiresAt,
    },
  });

  return {
    rawConfirmationId,
    expiresAt,
    requiresHighValueAcknowledgement,
  };
}

export async function lockConfirmationByRawId(
  tx: Prisma.TransactionClient,
  rawConfirmationId: string,
): Promise<OrderConfirmation> {
  const trimmed = rawConfirmationId.trim();
  if (!trimmed) {
    throw new HttpError("confirmationId is required.", 400, {
      code: "MISSING_CONFIRMATION_ID",
    });
  }

  const hashedId = hashConfirmationId(trimmed);

  // Acquire exclusive row lock to serialize concurrent checkout/ack attempts
  await tx.$queryRaw`
    SELECT id
    FROM "OrderConfirmation"
    WHERE "confirmationId" = ${hashedId}
    FOR UPDATE
  `;

  const record = await tx.orderConfirmation.findUnique({
    where: { confirmationId: hashedId },
  });

  if (!record) {
    throw new HttpError("Invalid order confirmation ID.", 404, {
      code: "CONFIRMATION_NOT_FOUND",
    });
  }

  return record;
}

export function assertConfirmationOwnershipAndFreshness(
  record: OrderConfirmation,
  userId: string,
): void {
  if (record.userId !== userId) {
    throw new HttpError(
      "Forbidden: confirmation belongs to another user.",
      403,
      { code: "FORBIDDEN_CONFIRMATION" },
    );
  }

  if (record.consumedAt !== null) {
    throw new HttpError("Order confirmation has already been consumed.", 409, {
      code: "CONFIRMATION_ALREADY_CONSUMED",
    });
  }

  if (record.invalidatedAt !== null) {
    throw new HttpError(
      "Order confirmation was invalidated because your cart changed. Please generate a new preview.",
      409,
      { code: "CONFIRMATION_INVALIDATED" },
    );
  }

  if (record.expiresAt <= new Date()) {
    throw new HttpError(
      "Order confirmation has expired. Please generate a new preview.",
      410,
      { code: "CONFIRMATION_EXPIRED" },
    );
  }
}

export async function claimConfirmationRecord(
  tx: Prisma.TransactionClient,
  confirmationDbId: string,
  extraData?: { highValueAckAt?: Date },
): Promise<void> {
  const now = new Date();
  const updated = await tx.orderConfirmation.updateMany({
    where: {
      id: confirmationDbId,
      consumedAt: null,
      invalidatedAt: null,
    },
    data: {
      consumedAt: now,
      ...(extraData?.highValueAckAt ? { highValueAckAt: extraData.highValueAckAt } : {}),
    },
  });

  if (updated.count !== 1) {
    throw new HttpError("Order confirmation has already been consumed.", 409, {
      code: "CONFIRMATION_ALREADY_CONSUMED",
    });
  }
}
