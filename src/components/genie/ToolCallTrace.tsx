"use client";

import { useState } from "react";

interface ToolCallTraceProps {
  toolName: string;
  state: string;
  output?: unknown;
  errorText?: string;
}

const TOOL_LABELS: Record<string, { label: string; running: string }> = {
  search_restaurants: {
    label: "Search restaurants",
    running: "Searching restaurants...",
  },
  get_menu: {
    label: "Check restaurant menu",
    running: "Checking restaurant menu...",
  },
  add_to_cart: {
    label: "Add dish to cart",
    running: "Adding dish to cart...",
  },
  view_cart: {
    label: "Sync shopping cart",
    running: "Updating cart...",
  },
  preview_order: {
    label: "Prepare order preview",
    running: "Preparing checkout...",
  },
  place_order: {
    label: "Place confirmed order",
    running: "Placing order...",
  },
  track_order: {
    label: "Track order status",
    running: "Checking order status...",
  },
  cancel_order: {
    label: "Cancel order",
    running: "Cancelling order...",
  },
};

function summarizeToolResult(
  toolName: string,
  output: unknown,
  errorText?: string,
): string | null {
  if (errorText) {
    return errorText;
  }
  if (!output || typeof output !== "object") {
    return null;
  }
  const obj = output as Record<string, unknown>;

  switch (toolName) {
    case "search_restaurants": {
      const list = Array.isArray(obj.restaurants) ? obj.restaurants : [];
      return `Found ${list.length} restaurant${list.length === 1 ? "" : "s"}`;
    }
    case "get_menu": {
      const list = Array.isArray(obj.dishes) ? obj.dishes : [];
      return `Loaded ${list.length} eligible dish${list.length === 1 ? "" : "es"}`;
    }
    case "add_to_cart":
    case "view_cart": {
      const qty = typeof obj.totalQuantity === "number" ? obj.totalQuantity : 0;
      const subtotal = typeof obj.subtotal === "number" ? obj.subtotal : 0;
      return `${qty} item${qty === 1 ? "" : "s"} • Subtotal ₹${subtotal}`;
    }
    case "preview_order": {
      const total = typeof obj.total === "number" ? obj.total : 0;
      const hv = obj.requiresHighValueAcknowledgement === true;
      return hv
        ? `Preview ₹${total} (requires high-value acknowledgement)`
        : `Preview ready • Total ₹${total}`;
    }
    case "place_order": {
      const orderId = typeof obj.orderId === "string" ? obj.orderId : "";
      const status = typeof obj.status === "string" ? obj.status : "PLACED";
      return orderId ? `Order ${orderId} • ${status}` : `Order ${status}`;
    }
    case "track_order": {
      const status =
        typeof obj.currentStatus === "string" ? obj.currentStatus : "";
      return status ? `Current status: ${status}` : null;
    }
    case "cancel_order": {
      const status = typeof obj.status === "string" ? obj.status : "CANCELLED";
      return `Status: ${status}`;
    }
    default:
      return null;
  }
}

export function ToolCallTrace({
  toolName,
  state,
  output,
  errorText,
}: ToolCallTraceProps) {
  const [expanded, setExpanded] = useState(false);

  const meta = TOOL_LABELS[toolName] ?? {
    label: toolName,
    running: `Running ${toolName}...`,
  };

  const isFailed = state === "output-error" || state === "output-denied";
  const isCompleted = state === "output-available";
  const statusLabel = isFailed
    ? "Failed"
    : isCompleted
      ? "Completed"
      : "Running";

  const statusClasses = isFailed
    ? "border-rose-200 bg-rose-50 text-rose-700"
    : isCompleted
      ? "border-emerald-200 bg-emerald-50 text-emerald-700"
      : "border-amber-200 bg-amber-50 text-amber-800";

  const summary = summarizeToolResult(toolName, output, errorText);

  return (
    <div className="rounded-xl border border-border-warm bg-background/80 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-surface-muted font-mono text-[10px] font-bold text-accent">
            MCP
          </span>
          <span className="truncate font-semibold text-foreground">
            {isCompleted || isFailed ? meta.label : meta.running}
          </span>
          <code className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-stone-600">
            {toolName}
          </code>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${statusClasses}`}
          >
            {statusLabel}
          </span>
          {summary ? (
            <button
              type="button"
              onClick={() => setExpanded((prev) => !prev)}
              className="text-[11px] font-medium text-stone-500 hover:text-foreground"
            >
              {expanded ? "Hide" : "Details"}
            </button>
          ) : null}
        </div>
      </div>

      {summary ? (
        <p
          className={`mt-1 text-[11px] ${
            isFailed ? "text-rose-700" : "text-stone-600"
          } ${expanded ? "whitespace-pre-wrap" : "truncate"}`}
        >
          {summary}
        </p>
      ) : null}
    </div>
  );
}
