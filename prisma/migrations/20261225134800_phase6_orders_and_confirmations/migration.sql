-- AlterEnum
BEGIN;
CREATE TYPE "OrderStatus_new" AS ENUM ('PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED');
ALTER TABLE "public"."Order" ALTER COLUMN "status" DROP DEFAULT;
ALTER TABLE "Order" ALTER COLUMN "status" TYPE "OrderStatus_new" USING ("status"::text::"OrderStatus_new");
ALTER TYPE "OrderStatus" RENAME TO "OrderStatus_old";
ALTER TYPE "OrderStatus_new" RENAME TO "OrderStatus";
DROP TYPE "public"."OrderStatus_old";
ALTER TABLE "Order" ALTER COLUMN "status" SET DEFAULT 'PLACED';
COMMIT;

-- DropIndex
DROP INDEX "OrderConfirmation_cartId_idx";

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "deliveryCharge" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "subtotal" INTEGER NOT NULL DEFAULT 0,
ALTER COLUMN "status" SET DEFAULT 'PLACED';

-- AlterTable
ALTER TABLE "OrderConfirmation" ADD COLUMN     "deliveryCharge" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "highValueAckAt" TIMESTAMP(3),
ADD COLUMN     "invalidatedAt" TIMESTAMP(3),
ADD COLUMN     "isPlaceable" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "requiresHighValueAck" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "subtotal" INTEGER NOT NULL DEFAULT 0;

-- CreateIndex
CREATE INDEX "OrderConfirmation_cartId_invalidatedAt_consumedAt_idx" ON "OrderConfirmation"("cartId", "invalidatedAt", "consumedAt");
