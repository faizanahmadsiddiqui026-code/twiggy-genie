import type { NextRequest } from "next/server";
import { handleApiError, requireAuthenticatedUser } from "@/lib/auth/server";
import {
  isTerminalOrderStatus,
  ORDER_STATUS_MESSAGES,
} from "@/lib/order-status";
import { orderIdParamSchema } from "@/lib/validation/order";
import { getUserOrderById } from "@/services/order.service";
import type { OrderDto, OrderStatusHistoryDto } from "@/types/order";

const SSE_POLL_INTERVAL_MS = 3000;
const SSE_HEARTBEAT_INTERVAL_MS = 15000;
const SSE_MAX_STREAM_DURATION_MS = 50000;

function formatSseMessage(params: {
  event: string;
  id?: string;
  data: unknown;
}): string {
  const lines: string[] = [];
  if (params.id) {
    lines.push(`id: ${params.id}`);
  }
  lines.push(`event: ${params.event}`);
  lines.push(`data: ${JSON.stringify(params.data)}`);
  return `${lines.join("\n")}\n\n`;
}

function getUnseenHistoryEntries(
  history: OrderStatusHistoryDto[],
  lastEventId: string | null,
): OrderStatusHistoryDto[] {
  if (!lastEventId) {
    return history;
  }
  const index = history.findIndex((entry) => entry.id === lastEventId);
  if (index === -1) {
    return history;
  }
  return history.slice(index + 1);
}

function buildStatusEventId(order: OrderDto): string {
  const latestHistory = order.statusHistory[order.statusHistory.length - 1];
  return latestHistory?.id ?? `${order.id}:${order.status}`;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
): Promise<Response> {
  try {
    const user = await requireAuthenticatedUser(request);
    const rawParams = await context.params;
    const orderId = orderIdParamSchema.parse(rawParams.id);

    // Enforces ownership (returns 404 if missing or owned by another user)
    const initialOrder = await getUserOrderById(user, orderId);

    const lastEventId =
      request.headers.get("last-event-id") ??
      request.nextUrl.searchParams.get("lastEventId");

    const encoder = new TextEncoder();

    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        let closed = false;
        let lastKnownStatus = initialOrder.status;
        let lastKnownHistoryCount = initialOrder.statusHistory.length;
        const sentHistoryIds = new Set<string>();

        let pollTimer: ReturnType<typeof setInterval> | null = null;
        let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
        let maxDurationTimer: ReturnType<typeof setTimeout> | null = null;

        const cleanup = () => {
          if (closed) {
            return;
          }
          closed = true;
          if (pollTimer) clearInterval(pollTimer);
          if (heartbeatTimer) clearInterval(heartbeatTimer);
          if (maxDurationTimer) clearTimeout(maxDurationTimer);
          request.signal.removeEventListener("abort", cleanup);
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        };

        const enqueue = (chunk: string) => {
          if (closed) {
            return;
          }
          try {
            controller.enqueue(encoder.encode(chunk));
          } catch {
            cleanup();
          }
        };

        const emitStatusSnapshot = (order: OrderDto) => {
          enqueue(
            formatSseMessage({
              event: "status",
              id: buildStatusEventId(order),
              data: {
                orderId: order.id,
                status: order.status,
                message: ORDER_STATUS_MESSAGES[order.status],
                statusChangedAt: order.statusChangedAt,
                updatedAt: order.updatedAt,
                statusHistory: order.statusHistory,
              },
            }),
          );
        };

        const emitHistoryEntries = (entries: OrderStatusHistoryDto[]) => {
          for (const entry of entries) {
            if (sentHistoryIds.has(entry.id)) {
              continue;
            }
            sentHistoryIds.add(entry.id);
            enqueue(
              formatSseMessage({
                event: "history",
                id: entry.id,
                data: entry,
              }),
            );
          }
        };

        request.signal.addEventListener("abort", cleanup);

        // Mark previously acknowledged history entries if Last-Event-ID matches
        if (lastEventId) {
          const idx = initialOrder.statusHistory.findIndex(
            (item) => item.id === lastEventId,
          );
          if (idx >= 0) {
            for (let i = 0; i <= idx; i += 1) {
              sentHistoryIds.add(initialOrder.statusHistory[i]!.id);
            }
          }
        }

        // Send initial status and unseen history immediately
        enqueue("retry: 3000\n\n");
        emitStatusSnapshot(initialOrder);
        emitHistoryEntries(
          getUnseenHistoryEntries(initialOrder.statusHistory, lastEventId),
        );

        if (isTerminalOrderStatus(initialOrder.status)) {
          cleanup();
          return;
        }

        heartbeatTimer = setInterval(() => {
          enqueue(
            formatSseMessage({
              event: "heartbeat",
              data: { timestamp: new Date().toISOString() },
            }),
          );
        }, SSE_HEARTBEAT_INTERVAL_MS);

        maxDurationTimer = setTimeout(() => {
          cleanup();
        }, SSE_MAX_STREAM_DURATION_MS);

        let pollingInFlight = false;
        pollTimer = setInterval(() => {
          if (closed || pollingInFlight) {
            return;
          }
          pollingInFlight = true;
          void getUserOrderById(user, orderId)
            .then((latest) => {
              if (closed) {
                return;
              }
              const newEntries = latest.statusHistory.filter(
                (entry) => !sentHistoryIds.has(entry.id),
              );
              if (
                latest.status !== lastKnownStatus ||
                latest.statusHistory.length !== lastKnownHistoryCount ||
                newEntries.length > 0
              ) {
                lastKnownStatus = latest.status;
                lastKnownHistoryCount = latest.statusHistory.length;
                emitHistoryEntries(newEntries);
                emitStatusSnapshot(latest);
              }

              if (isTerminalOrderStatus(latest.status)) {
                cleanup();
              }
            })
            .catch(() => {
              cleanup();
            })
            .finally(() => {
              pollingInFlight = false;
            });
        }, SSE_POLL_INTERVAL_MS);
      },
    });

    return new Response(stream, {
      status: 200,
      headers: {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-cache, no-transform",
        Connection: "keep-alive",
        "X-Accel-Buffering": "no",
      },
    });
  } catch (error: unknown) {
    return handleApiError(error);
  }
}
