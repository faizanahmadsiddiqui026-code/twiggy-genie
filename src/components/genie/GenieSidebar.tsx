"use client";

import Link from "next/link";
import { BrandLogo } from "@/components/BrandLogo";
import type { SafeUserWithProfile } from "@/types/auth";
import type { GenieConversationSummaryDto } from "@/types/genie";

interface GenieSidebarProps {
  user: SafeUserWithProfile;
  conversations: GenieConversationSummaryDto[];
  activeConversationId: string | null;
  onNewChat: () => void;
  onSelectConversation: (conversationId: string) => void;
  onDeleteConversation: (conversationId: string) => void;
  onLogout: () => Promise<void>;
  loggingOut?: boolean;
}

export function GenieSidebar({
  user,
  conversations,
  activeConversationId,
  onNewChat,
  onSelectConversation,
  onDeleteConversation,
  onLogout,
  loggingOut = false,
}: GenieSidebarProps) {
  return (
    <aside className="flex h-full flex-col bg-surface">
      <div className="border-b border-border-warm p-4">
        <BrandLogo />
        <button
          type="button"
          onClick={onNewChat}
          className="mt-4 w-full rounded-full bg-accent px-4 py-2.5 text-xs font-semibold text-white shadow-sm shadow-orange-500/20 transition-colors hover:bg-accent-hover"
        >
          + New chat
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3">
        <p className="px-2 pb-2 text-[11px] font-semibold tracking-wider text-stone-400 uppercase">
          Previous conversations
        </p>

        {conversations.length === 0 ? (
          <p className="px-2 text-xs text-stone-500">
            No conversations yet. Start chatting with Genie!
          </p>
        ) : (
          <ul className="space-y-1">
            {conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              return (
                <li
                  key={conv.id}
                  className={`group flex items-center justify-between gap-1 rounded-xl px-2.5 py-2 text-xs transition-colors ${
                    isActive
                      ? "bg-surface-muted font-semibold text-accent"
                      : "text-stone-700 hover:bg-background"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectConversation(conv.id)}
                    className="min-w-0 flex-1 truncate text-left"
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete conversation ${conv.title}`}
                    onClick={() => onDeleteConversation(conv.id)}
                    className="shrink-0 rounded px-1.5 py-0.5 text-[11px] text-stone-400 opacity-70 hover:bg-rose-50 hover:text-rose-600 group-hover:opacity-100"
                  >
                    ×
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="space-y-3 border-t border-border-warm bg-background/60 p-4 text-xs">
        <div className="rounded-2xl border border-border-warm bg-surface p-3">
          <p className="truncate font-bold text-foreground">{user.name}</p>
          <p className="truncate text-[11px] text-stone-500">
            {user.city} • {user.preference?.diet ?? "veg"}
          </p>
          {user.preference && user.preference.allergens.length > 0 ? (
            <p className="mt-1 truncate text-[10px] text-rose-700">
              No {user.preference.allergens.join(", ")}
            </p>
          ) : null}
        </div>

        <nav className="grid grid-cols-2 gap-2" aria-label="Account links">
          <Link
            href="/orders"
            className="rounded-xl border border-border-warm bg-surface px-3 py-2 text-center font-semibold text-stone-700 hover:border-accent/40 hover:text-foreground"
          >
            Order history
          </Link>
          <Link
            href="/profile"
            className="rounded-xl border border-border-warm bg-surface px-3 py-2 text-center font-semibold text-stone-700 hover:border-accent/40 hover:text-foreground"
          >
            User profile
          </Link>
        </nav>

        <button
          type="button"
          disabled={loggingOut}
          onClick={() => void onLogout()}
          className="w-full rounded-xl border border-border-warm bg-surface px-3 py-2 text-xs font-semibold text-stone-700 transition-colors hover:border-rose-200 hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50"
        >
          {loggingOut ? "Signing out..." : "Logout"}
        </button>
      </div>
    </aside>
  );
}
