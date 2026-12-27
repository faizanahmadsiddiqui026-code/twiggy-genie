"use client";

import {
  getToolOrDynamicToolName,
  isToolUIPart,
  type UIMessage,
} from "ai";
import { DishCard } from "@/components/genie/DishCard";
import { GenieOrderTrackerCard } from "@/components/genie/GenieOrderTrackerCard";
import {
  OrderConfirmationPanel,
  type PreviewToolPayload,
} from "@/components/genie/OrderConfirmationPanel";
import { RestaurantCard } from "@/components/genie/RestaurantCard";
import { ToolCallTrace } from "@/components/genie/ToolCallTrace";
import type { OrderStatus } from "@/generated/prisma/client";
import type {
  GenieDishCardDto,
  GenieRestaurantCardDto,
  PendingCheckoutSafeDto,
} from "@/types/genie";

interface GenieMessageProps {
  message: UIMessage;
  activePendingCheckout: PendingCheckoutSafeDto | null;
  onQuickPrompt: (prompt: string) => void;
  onConfirmAction: (
    action: "acknowledge_high_value" | "confirm_order" | "cancel_preview",
    pendingCheckoutId?: string,
  ) => Promise<void>;
  onRefreshPreview: () => void;
  busy?: boolean;
  confirmLoading?: boolean;
}

export function GenieMessage({
  message,
  activePendingCheckout,
  onQuickPrompt,
  onConfirmAction,
  onRefreshPreview,
  busy = false,
  confirmLoading = false,
}: GenieMessageProps) {
  const isUser = message.role === "user";

  if (isUser) {
    const userText = message.parts
      .filter(
        (part): part is { type: "text"; text: string } =>
          part.type === "text" && typeof part.text === "string",
      )
      .map((part) => part.text)
      .join("\n");

    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-3xl rounded-br-md bg-accent px-4 py-3 text-sm leading-relaxed text-white shadow-sm sm:max-w-[75%]">
          <p className="whitespace-pre-wrap">{userText}</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex justify-start">
      <div className="w-full max-w-[95%] space-y-3 sm:max-w-[88%]">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-surface-muted text-xs font-extrabold text-accent">
            G
          </span>
          <span className="text-xs font-bold text-stone-600">Twiggy Genie</span>
        </div>

        <div className="space-y-3">
          {message.parts.map((part, index) => {
            if (part.type === "text") {
              if (!part.text.trim()) {
                return null;
              }
              return (
                <div
                  key={`text-${index}`}
                  className="rounded-3xl rounded-tl-md border border-border-warm bg-surface px-4 py-3 text-sm leading-relaxed text-foreground shadow-xs"
                >
                  <p className="whitespace-pre-wrap">{part.text}</p>
                </div>
              );
            }

            if (isToolUIPart(part)) {
              const toolName = getToolOrDynamicToolName(part);
              const output =
                part.state === "output-available" ? part.output : undefined;
              const errorText =
                part.state === "output-error" ? part.errorText : undefined;

              const outObj =
                output && typeof output === "object"
                  ? (output as Record<string, unknown>)
                  : null;

              return (
                <div key={`${part.toolCallId}-${index}`} className="space-y-2.5">
                  <ToolCallTrace
                    toolName={toolName}
                    state={part.state}
                    output={output}
                    errorText={errorText}
                  />

                  {part.state === "output-available" &&
                  toolName === "search_restaurants" &&
                  outObj &&
                  Array.isArray(outObj.restaurants) &&
                  outObj.restaurants.length > 0 ? (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {(outObj.restaurants as GenieRestaurantCardDto[])
                        .slice(0, 6)
                        .map((restaurant) => (
                          <RestaurantCard
                            key={restaurant.restaurantId}
                            restaurant={restaurant}
                            disabled={busy}
                            onBrowseMenu={(id, name) =>
                              onQuickPrompt(
                                `Show me the menu for ${name} (${id}).`,
                              )
                            }
                          />
                        ))}
                    </div>
                  ) : null}

                  {part.state === "output-available" &&
                  toolName === "get_menu" &&
                  outObj &&
                  Array.isArray(outObj.dishes) &&
                  outObj.dishes.length > 0 ? (
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {(outObj.dishes as GenieDishCardDto[])
                        .slice(0, 8)
                        .map((dish) => (
                          <DishCard
                            key={dish.dishId}
                            dish={dish}
                            disabled={busy}
                            onAddDish={(id, name) =>
                              onQuickPrompt(
                                `Add ${name} (${id}) to my cart.`,
                              )
                            }
                          />
                        ))}
                    </div>
                  ) : null}

                  {part.state === "output-available" &&
                  toolName === "preview_order" &&
                  outObj ? (
                    <OrderConfirmationPanel
                      preview={outObj as unknown as PreviewToolPayload}
                      activePendingCheckout={activePendingCheckout}
                      onConfirmAction={onConfirmAction}
                      onRefreshPreview={onRefreshPreview}
                      actionLoading={confirmLoading}
                    />
                  ) : null}

                  {part.state === "output-available" &&
                  (toolName === "place_order" || toolName === "track_order") &&
                  outObj &&
                  typeof outObj.orderId === "string" ? (
                    <GenieOrderTrackerCard
                      orderId={outObj.orderId}
                      initialStatus={
                        ((outObj.status ??
                          outObj.currentStatus ??
                          "PLACED") as OrderStatus)
                      }
                      restaurantName={
                        outObj.restaurant &&
                        typeof outObj.restaurant === "object"
                          ? String(
                              (outObj.restaurant as { restaurantName?: string })
                                .restaurantName ?? "",
                            )
                          : undefined
                      }
                      totalAmount={
                        typeof outObj.total === "number"
                          ? outObj.total
                          : undefined
                      }
                      etaMinutes={
                        outObj.deliveryEta &&
                        typeof outObj.deliveryEta === "object" &&
                        typeof (outObj.deliveryEta as { etaMinutes?: unknown })
                          .etaMinutes === "number"
                          ? (outObj.deliveryEta as { etaMinutes: number })
                              .etaMinutes
                          : undefined
                      }
                      initialHistory={
                        Array.isArray(outObj.statusHistory)
                          ? (outObj.statusHistory as Array<{
                              id: string;
                              previousStatus: OrderStatus | null;
                              newStatus: OrderStatus;
                              note: string | null;
                              createdAt: string;
                            }>)
                          : []
                      }
                    />
                  ) : null}
                </div>
              );
            }

            return null;
          })}
        </div>
      </div>
    </div>
  );
}
