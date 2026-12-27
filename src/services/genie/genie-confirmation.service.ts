import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import type { GeniePendingCheckout } from "@/generated/prisma/client";
import { HttpError } from "@/lib/errors";
import { prisma } from "@/lib/prisma";
import { acknowledgeHighValueOrder } from "@/services/order.service";
import { hashConfirmationId } from "@/services/order-confirmation.service";
import type { SafeUserWithProfile } from "@/types/auth";
import type { PendingCheckoutSafeDto } from "@/types/genie";

const AES_ALGORITHM = "aes-256-gcm";
const HKDF_SALT = Buffer.from("twiggy-genie-pending-confirmation-v1", "utf8");
const HKDF_INFO = Buffer.from("confirmation-encryption-key", "utf8");

function getConfirmationEncryptionKey(): Buffer {
  const authSecret = process.env.AUTH_SECRET;
  if (!authSecret) {
    throw new HttpError("Server confirmation secret is not configured.", 500, {
      code: "CONFIRMATION_SECRET_MISSING",
    });
  }
  const derived = hkdfSync(
    "sha256",
    Buffer.from(authSecret, "utf8"),
    HKDF_SALT,
    HKDF_INFO,
    32,
  );
  return Buffer.from(derived);
}

export function encryptConfirmationId(rawConfirmationId: string): string {
  const key = getConfirmationEncryptionKey();
  const iv = randomBytes(12);
  const cipher = createCipheriv(AES_ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(rawConfirmationId, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

export function decryptConfirmationId(payload: string): string {
  const parts = payload.split(".");
  if (parts.length !== 3) {
    throw new HttpError("Invalid pending confirmation envelope.", 400, {
      code: "CONFIRMATION_INVALID",
    });
  }

  const [ivB64, tagB64, cipherB64] = parts;
  const key = getConfirmationEncryptionKey();
  const decipher = createDecipheriv(
    AES_ALGORITHM,
    key,
    Buffer.from(ivB64, "base64url"),
  );
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(cipherB64, "base64url")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function toSafePendingCheckoutDto(
  record: GeniePendingCheckout,
): PendingCheckoutSafeDto {
  return {
    id: record.id,
    sessionId: record.sessionId,
    cartId: record.cartId,
    subtotal: record.subtotal,
    deliveryCharge: record.deliveryCharge,
    totalAmount: record.totalAmount,
    requiresHighValueAck: record.requiresHighValueAck,
    highValueAcknowledged: record.highValueAcknowledged,
    status: record.status,
    expiresAt: record.expiresAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
  };
}

export async function createOrReplacePendingCheckout(params: {
  userId: string;
  sessionId: string;
  cartId: string;
  rawConfirmationId: string;
  subtotal: number;
  deliveryCharge: number;
  totalAmount: number;
  requiresHighValueAck: boolean;
  expiresAt: string;
}): Promise<PendingCheckoutSafeDto> {
  const now = new Date();
  const encryptedConfirmationId = encryptConfirmationId(
    params.rawConfirmationId,
  );
  const confirmationHash = hashConfirmationId(params.rawConfirmationId);

  const created = await prisma.$transaction(async (tx) => {
    await tx.geniePendingCheckout.updateMany({
      where: {
        userId: params.userId,
        sessionId: params.sessionId,
        status: {
          in: ["PENDING_CONFIRMATION", "HIGH_VALUE_ACK_REQUIRED"],
        },
      },
      data: {
        status: "INVALIDATED",
        invalidatedAt: now,
      },
    });

    return tx.geniePendingCheckout.create({
      data: {
        userId: params.userId,
        sessionId: params.sessionId,
        cartId: params.cartId,
        confirmationHash,
        encryptedConfirmationId,
        subtotal: params.subtotal,
        deliveryCharge: params.deliveryCharge,
        totalAmount: params.totalAmount,
        requiresHighValueAck: params.requiresHighValueAck,
        highValueAcknowledged: false,
        status: params.requiresHighValueAck
          ? "HIGH_VALUE_ACK_REQUIRED"
          : "PENDING_CONFIRMATION",
        expiresAt: new Date(params.expiresAt),
      },
    });
  }, { maxWait: 15000, timeout: 20000 });

  return toSafePendingCheckoutDto(created);
}

export async function getActivePendingCheckout(
  userId: string,
  sessionId: string,
): Promise<PendingCheckoutSafeDto | null> {
  const record = await prisma.geniePendingCheckout.findFirst({
    where: {
      userId,
      sessionId,
      status: {
        in: ["PENDING_CONFIRMATION", "HIGH_VALUE_ACK_REQUIRED"],
      },
    },
    orderBy: { createdAt: "desc" },
  });

  if (!record) {
    return null;
  }

  if (record.expiresAt <= new Date()) {
    const expired = await prisma.geniePendingCheckout.update({
      where: { id: record.id },
      data: { status: "EXPIRED" },
    });
    return toSafePendingCheckoutDto(expired);
  }

  return toSafePendingCheckoutDto(record);
}

async function loadOwnedPendingCheckoutRecord(
  userId: string,
  sessionId: string,
  pendingCheckoutId?: string,
): Promise<GeniePendingCheckout> {
  const record = pendingCheckoutId
    ? await prisma.geniePendingCheckout.findFirst({
        where: {
          id: pendingCheckoutId,
          userId,
          sessionId,
        },
      })
    : await prisma.geniePendingCheckout.findFirst({
        where: {
          userId,
          sessionId,
          status: {
            in: ["PENDING_CONFIRMATION", "HIGH_VALUE_ACK_REQUIRED"],
          },
        },
        orderBy: { createdAt: "desc" },
      });

  if (!record) {
    throw new HttpError(
      "No active pending checkout preview found for this conversation. Please preview your order first.",
      404,
      { code: "PENDING_CHECKOUT_NOT_FOUND" },
    );
  }

  if (
    record.status === "EXPIRED" ||
    ((record.status === "PENDING_CONFIRMATION" ||
      record.status === "HIGH_VALUE_ACK_REQUIRED") &&
      record.expiresAt <= new Date())
  ) {
    if (record.status !== "EXPIRED") {
      await prisma.geniePendingCheckout.update({
        where: { id: record.id },
        data: { status: "EXPIRED" },
      });
    }
    throw new HttpError(
      "Order preview confirmation has expired. Please run preview_order again.",
      410,
      { code: "CONFIRMATION_EXPIRED" },
    );
  }

  if (record.status === "INVALIDATED") {
    throw new HttpError(
      "Your cart changed after the preview was created. Please preview your order again.",
      409,
      { code: "CART_CHANGED_AFTER_PREVIEW" },
    );
  }

  if (record.status === "CANCELLED") {
    throw new HttpError("This order preview was cancelled.", 409, {
      code: "CONFIRMATION_INVALID",
    });
  }

  if (record.status === "CONFIRMED") {
    throw new HttpError("This order confirmation has already been used.", 409, {
      code: "CONFIRMATION_INVALID",
    });
  }

  return record;
}

export async function acknowledgePendingHighValueCheckout(
  user: SafeUserWithProfile,
  sessionId: string,
  pendingCheckoutId?: string,
): Promise<PendingCheckoutSafeDto> {
  const record = await loadOwnedPendingCheckoutRecord(
    user.id,
    sessionId,
    pendingCheckoutId,
  );

  if (!record.requiresHighValueAck) {
    throw new HttpError(
      "This order does not require high-value acknowledgement.",
      400,
      { code: "HIGH_VALUE_ACKNOWLEDGEMENT_NOT_REQUIRED" },
    );
  }

  if (record.highValueAcknowledged && record.status === "PENDING_CONFIRMATION") {
    return toSafePendingCheckoutDto(record);
  }

  const rawPreviewConfirmationId = decryptConfirmationId(
    record.encryptedConfirmationId,
  );

  const ack = await acknowledgeHighValueOrder(user, rawPreviewConfirmationId);

  const updated = await prisma.geniePendingCheckout.update({
    where: { id: record.id },
    data: {
      confirmationHash: hashConfirmationId(ack.confirmationId),
      encryptedConfirmationId: encryptConfirmationId(ack.confirmationId),
      highValueAcknowledged: true,
      status: "PENDING_CONFIRMATION",
      expiresAt: new Date(ack.confirmationExpiresAt),
    },
  });

  return toSafePendingCheckoutDto(updated);
}

export async function executeWithPendingConfirmation<T>(
  user: SafeUserWithProfile,
  sessionId: string,
  placeViaMcp: (rawConfirmationId: string) => Promise<T>,
  pendingCheckoutId?: string,
): Promise<{ result: T; pendingCheckout: PendingCheckoutSafeDto }> {
  const record = await loadOwnedPendingCheckoutRecord(
    user.id,
    sessionId,
    pendingCheckoutId,
  );

  if (record.requiresHighValueAck && !record.highValueAcknowledged) {
    throw new HttpError(
      "This order exceeds ₹2,000 and requires an explicit high-value acknowledgement before final confirmation.",
      409,
      { code: "HIGH_VALUE_ACKNOWLEDGEMENT_REQUIRED" },
    );
  }

  const rawConfirmationId = decryptConfirmationId(
    record.encryptedConfirmationId,
  );

  const result = await placeViaMcp(rawConfirmationId);

  const updated = await prisma.geniePendingCheckout.update({
    where: { id: record.id },
    data: {
      status: "CONFIRMED",
      confirmedAt: new Date(),
    },
  });

  return {
    result,
    pendingCheckout: toSafePendingCheckoutDto(updated),
  };
}

export async function cancelPendingCheckout(
  userId: string,
  sessionId: string,
  pendingCheckoutId?: string,
): Promise<PendingCheckoutSafeDto | null> {
  const record = await loadOwnedPendingCheckoutRecord(
    userId,
    sessionId,
    pendingCheckoutId,
  ).catch((err) => {
    if (
      err instanceof HttpError &&
      err.code === "PENDING_CHECKOUT_NOT_FOUND"
    ) {
      return null;
    }
    throw err;
  });

  if (!record) {
    return null;
  }

  const updated = await prisma.geniePendingCheckout.update({
    where: { id: record.id },
    data: { status: "CANCELLED" },
  });
  return toSafePendingCheckoutDto(updated);
}
