"use client";

function readCookie(name: string): string | null {
  if (typeof document === "undefined") {
    return null;
  }
  const prefix = `${name}=`;
  for (const part of document.cookie.split(";")) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

export async function ensureCsrfToken(): Promise<string> {
  const existing = readCookie("tg_csrf");
  if (existing) {
    return existing;
  }

  const res = await fetch("/api/auth/csrf", {
    method: "GET",
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error("Unable to initialize CSRF protection token.");
  }
  const data = (await res.json()) as { csrfToken: string };
  return data.csrfToken;
}

export async function fetchWithCsrf(
  url: string,
  init: RequestInit,
): Promise<Response> {
  const token = await ensureCsrfToken();
  const headers = new Headers(init.headers);
  headers.set("x-csrf-token", token);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  return fetch(url, {
    ...init,
    credentials: "same-origin",
    headers,
  });
}
