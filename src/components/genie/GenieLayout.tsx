"use client";

import type { UIMessage } from "ai";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { GenieCartPanel } from "@/components/genie/GenieCartPanel";
import { GenieChat } from "@/components/genie/GenieChat";
import { GenieSidebar } from "@/components/genie/GenieSidebar";
import { fetchWithCsrf } from "@/lib/client/csrf";
import type { SafeUserWithProfile } from "@/types/auth";
import type {
  GenieCartDto,
  GenieConversationDetailDto,
  GenieConversationSummaryDto,
  PendingCheckoutSafeDto,
} from "@/types/genie";

export function GenieLayout() {
  const router = useRouter();
  const [bootLoading, setBootLoading] = useState(true);
  const [user, setUser] = useState<SafeUserWithProfile | null>(null);
  const [conversations, setConversations] = useState<
    GenieConversationSummaryDto[]
  >([]);
  const [activeConversationId, setActiveConversationId] = useState<
    string | null
  >(null);
  const [chatKey, setChatKey] = useState<string>("new-chat-0");
  const [loadedMessages, setLoadedMessages] = useState<UIMessage[]>([]);
  const [pendingCheckout, setPendingCheckout] =
    useState<PendingCheckoutSafeDto | null>(null);
  const [cart, setCart] = useState<GenieCartDto | null>(null);
  const [cartLoading, setCartLoading] = useState(false);
  const [cartMutating, setCartMutating] = useState(false);
  const [confirmLoading, setConfirmLoading] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [mobileLeftOpen, setMobileLeftOpen] = useState(false);
  const [mobileCartOpen, setMobileCartOpen] = useState(false);
  const [externalPromptSignal, setExternalPromptSignal] = useState<{
    id: number;
    text: string;
  } | null>(null);
  const activeConvIdRef = useRef<string | null>(null);

  const refreshCart = useCallback(async () => {
    setCartLoading(true);
    try {
      const res = await fetch("/api/genie/cart", {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { cart: GenieCartDto };
        setCart(data.cart);
      }
    } finally {
      setCartLoading(false);
    }
  }, [router]);

  const refreshConversations = useCallback(async () => {
    const res = await fetch("/api/genie/conversations", {
      credentials: "same-origin",
      cache: "no-store",
    });
    if (res.ok) {
      const data = (await res.json()) as {
        conversations: GenieConversationSummaryDto[];
      };
      setConversations(data.conversations);
    }
  }, []);

  const loadConversationDetail = useCallback(
    async (convId: string, resetChatMount = true) => {
      const res = await fetch(`/api/genie/conversations/${convId}`, {
        credentials: "same-origin",
        cache: "no-store",
      });
      if (res.status === 401) {
        router.push("/login");
        return;
      }
      if (!res.ok) {
        setBannerError("Unable to load conversation.");
        return;
      }
      const data = (await res.json()) as GenieConversationDetailDto;
      activeConvIdRef.current = data.conversation.id;
      setActiveConversationId(data.conversation.id);
      setPendingCheckout(data.pendingCheckout);
      if (resetChatMount) {
        const uiMsgs: UIMessage[] = data.messages.map((m) => ({
          id: m.id,
          role: m.role,
          parts: (m.parts.length > 0
            ? m.parts
            : [{ type: "text", text: m.content }]) as UIMessage["parts"],
        }));
        setLoadedMessages(uiMsgs);
        setChatKey(`${data.conversation.id}-${Date.now()}`);
      }
    },
    [router],
  );

  useEffect(() => {
    let active = true;
    async function bootstrap() {
      try {
        const meRes = await fetch("/api/auth/me", {
          credentials: "same-origin",
          cache: "no-store",
        });
        if (meRes.status === 401) {
          router.replace("/login");
          return;
        }
        if (!meRes.ok) {
          throw new Error("Unable to verify your session.");
        }
        const meData = (await meRes.json()) as { user: SafeUserWithProfile };
        if (!active) return;
        setUser(meData.user);
        await Promise.all([refreshConversations(), refreshCart()]);
      } catch (err: unknown) {
        if (active) {
          setBannerError(
            err instanceof Error ? err.message : "Failed to initialize Genie.",
          );
        }
      } finally {
        if (active) {
          setBootLoading(false);
        }
      }
    }
    void bootstrap();
    return () => {
      active = false;
    };
  }, [router, refreshConversations, refreshCart]);

  function handleNewChat() {
    activeConvIdRef.current = null;
    setActiveConversationId(null);
    setPendingCheckout(null);
    setLoadedMessages([]);
    setChatKey(`new-chat-${Date.now()}`);
    setMobileLeftOpen(false);
    setBannerError(null);
  }

  async function handleSelectConversation(convId: string) {
    setMobileLeftOpen(false);
    setBannerError(null);
    await loadConversationDetail(convId, true);
  }

  async function handleDeleteConversation(convId: string) {
    const res = await fetchWithCsrf(`/api/genie/conversations/${convId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await refreshConversations();
      if (activeConversationId === convId) {
        handleNewChat();
      }
    }
  }

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetchWithCsrf("/api/auth/logout", { method: "POST" });
      router.push("/login");
    } finally {
      setLoggingOut(false);
    }
  }

  const handleConversationResolved = useCallback((id: string) => {
    activeConvIdRef.current = id;
    setActiveConversationId(id);
  }, []);

  const handleTurnFinished = useCallback(async () => {
    const convId = activeConvIdRef.current;
    await Promise.all([
      refreshCart(),
      refreshConversations(),
      convId ? loadConversationDetail(convId, false) : Promise.resolve(),
    ]);
  }, [refreshCart, refreshConversations, loadConversationDetail]);

  async function handleUpdateCartItem(cartItemId: string, quantity: number) {
    setCartMutating(true);
    setBannerError(null);
    try {
      const res = await fetchWithCsrf(`/api/cart/items/${cartItemId}`, {
        method: "PATCH",
        body: JSON.stringify({ quantity }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error ?? "Unable to update cart quantity.");
      }
      await refreshCart();
      if (activeConversationId) {
        await loadConversationDetail(activeConversationId, false);
      }
    } catch (err: unknown) {
      setBannerError(
        err instanceof Error ? err.message : "Failed to update cart.",
      );
    } finally {
      setCartMutating(false);
    }
  }

  async function handleRemoveCartItem(cartItemId: string) {
    setCartMutating(true);
    setBannerError(null);
    try {
      const res = await fetchWithCsrf(`/api/cart/items/${cartItemId}`, {
        method: "DELETE",
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        throw new Error(err.error ?? "Unable to remove item from cart.");
      }
      await refreshCart();
      if (activeConversationId) {
        await loadConversationDetail(activeConversationId, false);
      }
    } catch (err: unknown) {
      setBannerError(
        err instanceof Error ? err.message : "Failed to remove item.",
      );
    } finally {
      setCartMutating(false);
    }
  }

  async function handleConfirmAction(
    action: "acknowledge_high_value" | "confirm_order" | "cancel_preview",
    pendingCheckoutId?: string,
  ) {
    if (!activeConversationId) {
      setBannerError("No active conversation found for confirmation.");
      return;
    }
    setConfirmLoading(true);
    setBannerError(null);
    try {
      const res = await fetchWithCsrf("/api/genie/confirm", {
        method: "POST",
        body: JSON.stringify({
          conversationId: activeConversationId,
          pendingCheckoutId,
          action,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        pendingCheckout?: PendingCheckoutSafeDto | null;
      };
      if (!res.ok) {
        throw new Error(data.error ?? "Order confirmation failed.");
      }
      await Promise.all([
        loadConversationDetail(activeConversationId, true),
        refreshCart(),
        refreshConversations(),
      ]);
    } catch (err: unknown) {
      setBannerError(
        err instanceof Error ? err.message : "Unable to process confirmation.",
      );
    } finally {
      setConfirmLoading(false);
    }
  }

  if (bootLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <p className="text-sm font-medium text-stone-600">
          Loading Twiggy Genie...
        </p>
      </div>
    );
  }

  if (!user) {
    return null;
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-background">
      {/* Mobile top bar */}
      <header className="flex items-center justify-between border-b border-border-warm bg-surface px-4 py-3 lg:hidden">
        <button
          type="button"
          onClick={() => setMobileLeftOpen(true)}
          className="rounded-full border border-border-warm px-3 py-1.5 text-xs font-semibold text-foreground"
        >
          Menu
        </button>
        <span className="text-sm font-extrabold text-foreground">
          Twiggy <span className="text-accent">Genie</span>
        </span>
        <button
          type="button"
          onClick={() => setMobileCartOpen(true)}
          className="rounded-full bg-surface-muted px-3 py-1.5 text-xs font-semibold text-accent"
        >
          Cart ({cart?.totalQuantity ?? 0})
        </button>
      </header>

      {bannerError ? (
        <div className="flex items-center justify-between border-b border-rose-200 bg-rose-50 px-4 py-2 text-xs text-rose-800">
          <span>{bannerError}</span>
          <button
            type="button"
            onClick={() => setBannerError(null)}
            className="font-semibold underline"
          >
            Dismiss
          </button>
        </div>
      ) : null}

      <div className="relative flex min-h-0 flex-1">
        {/* Desktop Left Sidebar */}
        <div className="hidden w-72 shrink-0 border-r border-border-warm lg:block">
          <GenieSidebar
            user={user}
            conversations={conversations}
            activeConversationId={activeConversationId}
            onNewChat={handleNewChat}
            onSelectConversation={(id) => void handleSelectConversation(id)}
            onDeleteConversation={(id) => void handleDeleteConversation(id)}
            onLogout={handleLogout}
            loggingOut={loggingOut}
          />
        </div>

        {/* Mobile Left Drawer */}
        {mobileLeftOpen ? (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div className="h-full w-72 shadow-2xl">
              <GenieSidebar
                user={user}
                conversations={conversations}
                activeConversationId={activeConversationId}
                onNewChat={handleNewChat}
                onSelectConversation={(id) => void handleSelectConversation(id)}
                onDeleteConversation={(id) => void handleDeleteConversation(id)}
                onLogout={handleLogout}
                loggingOut={loggingOut}
              />
            </div>
            <button
              type="button"
              aria-label="Close sidebar drawer"
              onClick={() => setMobileLeftOpen(false)}
              className="flex-1 bg-black/30"
            />
          </div>
        ) : null}

        {/* Center Main Chat */}
        <main className="min-w-0 flex-1">
          <GenieChat
            chatKey={chatKey}
            user={user}
            initialMessages={loadedMessages}
            activeConversationId={activeConversationId}
            activePendingCheckout={pendingCheckout}
            onConversationResolved={handleConversationResolved}
            onTurnFinished={handleTurnFinished}
            onConfirmAction={handleConfirmAction}
            confirmLoading={confirmLoading}
            externalPromptSignal={externalPromptSignal}
          />
        </main>

        {/* Desktop Right Cart Panel */}
        <div className="hidden w-80 shrink-0 border-l border-border-warm lg:block">
          <GenieCartPanel
            cart={cart}
            loading={cartLoading}
            mutating={cartMutating}
            pendingCheckout={pendingCheckout}
            onRefreshCart={refreshCart}
            onUpdateQuantity={handleUpdateCartItem}
            onRemoveItem={handleRemoveCartItem}
            onRequestPreview={() =>
              setExternalPromptSignal({
                id: Date.now(),
                text: "Preview my order for checkout.",
              })
            }
          />
        </div>

        {/* Mobile Right Cart Drawer */}
        {mobileCartOpen ? (
          <div className="fixed inset-0 z-50 flex justify-end lg:hidden">
            <button
              type="button"
              aria-label="Close cart drawer"
              onClick={() => setMobileCartOpen(false)}
              className="flex-1 bg-black/30"
            />
            <div className="h-full w-80 shadow-2xl">
              <GenieCartPanel
                cart={cart}
                loading={cartLoading}
                mutating={cartMutating}
                pendingCheckout={pendingCheckout}
                onRefreshCart={refreshCart}
                onUpdateQuantity={handleUpdateCartItem}
                onRemoveItem={handleRemoveCartItem}
                onRequestPreview={() => {
                  setMobileCartOpen(false);
                  setExternalPromptSignal({
                    id: Date.now(),
                    text: "Preview my order for checkout.",
                  });
                }}
              />
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
