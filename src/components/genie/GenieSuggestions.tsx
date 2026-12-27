"use client";

const STARTER_PROMPTS = [
  "Find spicy vegetarian food.",
  "Something under ₹200.",
  "Find Jain-friendly meals.",
  "Show me quick delivery options.",
  "Find food without peanuts.",
  "Order my usual meal.",
] as const;

interface GenieSuggestionsProps {
  onSelectPrompt: (prompt: string) => void;
  disabled?: boolean;
}

export function GenieSuggestions({
  onSelectPrompt,
  disabled = false,
}: GenieSuggestionsProps) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold tracking-wider text-stone-500 uppercase">
        Suggested cravings
      </p>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {STARTER_PROMPTS.map((prompt) => (
          <button
            key={prompt}
            type="button"
            disabled={disabled}
            onClick={() => onSelectPrompt(prompt)}
            className="rounded-2xl border border-border-warm bg-surface px-4 py-3 text-left text-xs font-semibold text-foreground shadow-xs transition-all hover:-translate-y-0.5 hover:border-accent/50 hover:bg-surface-muted/60 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {prompt}
          </button>
        ))}
      </div>
    </div>
  );
}
