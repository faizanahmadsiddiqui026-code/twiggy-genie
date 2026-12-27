"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";

interface GenieInputProps {
  onSend: (text: string) => Promise<void> | void;
  onStop?: () => void;
  isStreaming: boolean;
  disabled?: boolean;
}

export function GenieInput({
  onSend,
  onStop,
  isStreaming,
  disabled = false,
}: GenieInputProps) {
  const [text, setText] = useState("");

  async function submitCurrent() {
    const trimmed = text.trim();
    if (!trimmed || isStreaming || disabled) {
      return;
    }
    setText("");
    await onSend(trimmed);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void submitCurrent();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      void submitCurrent();
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="border-t border-border-warm bg-surface/95 p-3 backdrop-blur sm:p-4"
    >
      <div className="mx-auto flex max-w-3xl items-end gap-2 rounded-3xl border border-border-warm bg-background p-2 shadow-sm focus-within:border-accent">
        <textarea
          rows={1}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={handleKeyDown}
          disabled={disabled}
          placeholder="Ask Genie for dishes, restaurants, cart changes, or checkout..."
          aria-label="Message Genie"
          className="max-h-36 min-h-10 flex-1 resize-none bg-transparent px-3 py-2 text-sm text-foreground placeholder:text-stone-400 focus:outline-none"
        />

        {isStreaming && onStop ? (
          <button
            type="button"
            onClick={onStop}
            className="shrink-0 rounded-full bg-stone-800 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-stone-900"
          >
            Stop
          </button>
        ) : (
          <button
            type="submit"
            disabled={!text.trim() || disabled}
            className="shrink-0 rounded-full bg-accent px-5 py-2 text-xs font-semibold text-white shadow-sm shadow-orange-500/20 transition-colors hover:bg-accent-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            Send
          </button>
        )}
      </div>
      <p className="mt-1.5 text-center text-[11px] text-stone-400">
        Dietary &amp; allergen rules are enforced server-side. Orders always
        require explicit confirmation.
      </p>
    </form>
  );
}
