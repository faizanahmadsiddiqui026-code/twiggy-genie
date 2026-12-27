"use client";

export function GenieTypingIndicator() {
  return (
    <div
      className="inline-flex items-center gap-2 rounded-2xl border border-border-warm bg-surface px-4 py-2.5 text-xs font-medium text-stone-600 shadow-xs"
      role="status"
      aria-live="polite"
    >
      <span className="flex items-center gap-1" aria-hidden="true">
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.2s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent [animation-delay:-0.1s]" />
        <span className="h-1.5 w-1.5 animate-bounce rounded-full bg-accent" />
      </span>
      <span>Genie is thinking...</span>
    </div>
  );
}
