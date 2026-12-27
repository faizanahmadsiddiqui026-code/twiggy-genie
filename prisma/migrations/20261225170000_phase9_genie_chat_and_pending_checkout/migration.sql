-- CreateEnum
CREATE TYPE "PendingCheckoutStatus" AS ENUM ('PENDING_CONFIRMATION', 'HIGH_VALUE_ACK_REQUIRED', 'CONFIRMED', 'CANCELLED', 'INVALIDATED', 'EXPIRED');

-- AlterTable
ALTER TABLE "ChatMessage" ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "parts" JSONB;

-- CreateTable
CREATE TABLE "GeniePendingCheckout" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "cartId" TEXT NOT NULL,
    "confirmationHash" TEXT NOT NULL,
    "encryptedConfirmationId" TEXT NOT NULL,
    "subtotal" INTEGER NOT NULL,
    "deliveryCharge" INTEGER NOT NULL,
    "totalAmount" INTEGER NOT NULL,
    "requiresHighValueAck" BOOLEAN NOT NULL DEFAULT false,
    "highValueAcknowledged" BOOLEAN NOT NULL DEFAULT false,
    "status" "PendingCheckoutStatus" NOT NULL DEFAULT 'PENDING_CONFIRMATION',
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "confirmedAt" TIMESTAMP(3),
    "invalidatedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "GeniePendingCheckout_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "GeniePendingCheckout_userId_sessionId_status_idx" ON "GeniePendingCheckout"("userId", "sessionId", "status");

-- CreateIndex
CREATE INDEX "GeniePendingCheckout_cartId_status_idx" ON "GeniePendingCheckout"("cartId", "status");

-- AddForeignKey
ALTER TABLE "GeniePendingCheckout" ADD CONSTRAINT "GeniePendingCheckout_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeniePendingCheckout" ADD CONSTRAINT "GeniePendingCheckout_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "ChatSession"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GeniePendingCheckout" ADD CONSTRAINT "GeniePendingCheckout_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;
