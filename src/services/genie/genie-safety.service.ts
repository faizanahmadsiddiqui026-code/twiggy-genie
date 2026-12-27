import { APICallError, LoadAPIKeyError, RetryError } from "ai";
import { getServerEnv } from "@/lib/env";
import { HttpError } from "@/lib/errors";

export const GROQ_BASE_URL = "https://api.groq.com/openai/v1";

const SENSITIVE_KEY_PATTERN =
  /^(token|rawToken|bearerToken|tokenHash|passwordHash|apiKey|groqApiKey|encryptedConfirmationId|confirmationHash|authSecret|cronSecret)$/i;

const TOKEN_VALUE_PATTERN =
  /\b(tg_tok_[A-Za-z0-9_-]+|tg_sess_[A-Za-z0-9_-]+|tg_conf_[A-Za-z0-9_-]+|gsk_[A-Za-z0-9_-]{15,}|sk-[A-Za-z0-9_-]{15,})\b/g;

const HESITATION_OR_REJECTION_PATTERN =
  /\b(no|nope|nah|cancel|stop|wait|maybe|later|not yet|hold on|don't|do not|change|swap|replace|another|different|instead|remove|edit)\b/i;

const EXPLICIT_AFFIRMATIVE_CONFIRMATION_PATTERN =
  /^(yes\s*,?\s*)?(please\s+)?(confirm(\s+(and\s+)?place)?(\s+(the|my)\s+order)?|place(\s+(the|my))?\s+order(\s+now)?|yes\s*,?\s*(place|confirm|go\s+ahead|proceed)(\s+(with\s+)?(the\s+)?order)?|go\s+ahead(\s+and\s+place(\s+(the|my)\s+order)?)?|proceed(\s+with(\s+the)?\s+order)?|i\s+confirm(\s+(the\s+)?order)?|confirm\s+it)[!. ]*$/i;

const EXPLICIT_HIGH_VALUE_ACK_PATTERN =
  /^(yes\s*,?\s*)?(i\s+)?(acknowledge|confirm|accept|approve)\b.*\b(high[- ]?value|2,?000|amount|total|above|exceeding)\b/i;

export function assertGroqConfigured(): {
  apiKey: string;
  modelName: string;
  baseURL: string;
} {
  const env = getServerEnv();
  if (!env.GROQ_API_KEY) {
    throw new HttpError(
      "Groq AI service is not configured on the server. Set GROQ_API_KEY in your environment.",
      503,
      { code: "AI_NOT_CONFIGURED" },
    );
  }
  return {
    apiKey: env.GROQ_API_KEY,
    modelName: env.GROQ_MODEL,
    baseURL: GROQ_BASE_URL,
  };
}

export function sanitizeUserMessageText(raw: string): string {
  return raw.replace(/\u0000/g, "").trim().slice(0, 2000);
}

export function extractPlainTextFromUiMessage(message: {
  content?: string;
  parts?: Array<{ type: string; text?: unknown }>;
}): string {
  if (Array.isArray(message.parts)) {
    const text = message.parts
      .filter((part) => part.type === "text" && typeof part.text === "string")
      .map((part) => part.text as string)
      .join("\n")
      .trim();
    if (text) {
      return sanitizeUserMessageText(text);
    }
  }
  if (typeof message.content === "string") {
    return sanitizeUserMessageText(message.content);
  }
  return "";
}

/**
 * Strict server-side authorization gate for natural-language order confirmation.
 * Rejects vague answers, browsing, hesitation, or cancellation/modification phrases.
 */
export function isExplicitAffirmativeConfirmation(userText: string): boolean {
  const normalized = userText.trim();
  if (!normalized || HESITATION_OR_REJECTION_PATTERN.test(normalized)) {
    return false;
  }
  return EXPLICIT_AFFIRMATIVE_CONFIRMATION_PATTERN.test(normalized);
}

export function isExplicitHighValueAcknowledgement(userText: string): boolean {
  const normalized = userText.trim();
  if (!normalized || HESITATION_OR_REJECTION_PATTERN.test(normalized)) {
    return false;
  }
  return EXPLICIT_HIGH_VALUE_ACK_PATTERN.test(normalized);
}

/**
 * Redacts raw credentials, hashes, and confirmation secrets before persisting
 * or returning tool outputs to the model/browser.
 */
export function redactSensitiveValue(value: unknown): unknown {
  if (typeof value === "string") {
    return value.replace(TOKEN_VALUE_PATTERN, "[REDACTED]");
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveValue(item));
  }
  if (value !== null && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        continue;
      }
      if (key === "confirmationId" && typeof val === "string") {
        out.confirmationPrefix = `${val.slice(0, 12)}...`;
        continue;
      }
      out[key] = redactSensitiveValue(val);
    }
    return out;
  }
  return value;
}

export function mapGroqProviderError(error: unknown): HttpError {
  if (error instanceof HttpError) {
    return error;
  }

  const candidate = RetryError.isInstance(error) ? error.lastError : error;

  if (LoadAPIKeyError.isInstance(candidate)) {
    return new HttpError(
      "Groq AI service is not configured on the server.",
      503,
      { code: "AI_NOT_CONFIGURED" },
    );
  }

  if (APICallError.isInstance(candidate)) {
    const status = candidate.statusCode;
    const msg = candidate.message ?? "";

    if (status === 401 || status === 403 || /invalid api key|unauthorized/i.test(msg)) {
      return new HttpError(
        "Groq AI authentication failed. Verify the server GROQ_API_KEY configuration.",
        502,
        { code: "AI_AUTH_FAILED" },
      );
    }

    if (
      status === 429 ||
      /rate.?limit|tokens per minute|requests per minute|requests per day/i.test(msg)
    ) {
      return new HttpError(
        "Groq free-tier rate limit exceeded. Please wait a moment and try again.",
        429,
        { code: "AI_RATE_LIMITED" },
      );
    }

    if (
      status === 404 ||
      /model.+(not found|does not exist|unavailable|decommissioned|not_found)/i.test(
        msg,
      )
    ) {
      return new HttpError(
        "The configured Groq model is currently unavailable. Check GROQ_MODEL configuration.",
        503,
        { code: "AI_MODEL_UNAVAILABLE" },
      );
    }

    if (
      status === 408 ||
      status === 504 ||
      /timeout|timed out/i.test(msg)
    ) {
      return new HttpError(
        "Groq AI request timed out. Please try again.",
        504,
        { code: "AI_TIMEOUT" },
      );
    }

    if (status !== undefined && status >= 500) {
      return new HttpError(
        "Groq AI service is temporarily unavailable. Please try again.",
        502,
        { code: "AI_PROVIDER_UNAVAILABLE" },
      );
    }
  }

  if (candidate instanceof Error) {
    const msg = candidate.message.replace(TOKEN_VALUE_PATTERN, "[REDACTED]");

    if (
      candidate.name === "TimeoutError" ||
      candidate.name === "AbortError" ||
      /timeout|timed out|ETIMEDOUT|UND_ERR_HEADERS_TIMEOUT/i.test(msg)
    ) {
      return new HttpError(
        "Groq AI request timed out. Please try again.",
        504,
        { code: "AI_TIMEOUT" },
      );
    }

    if (
      /fetch failed|network|ECONNREFUSED|ENOTFOUND|ECONNRESET|EAI_AGAIN|socket/i.test(
        msg,
      )
    ) {
      return new HttpError(
        "Unable to reach Groq AI service due to a network error. Please try again.",
        502,
        { code: "AI_NETWORK_ERROR" },
      );
    }

    if (/rate.?limit/i.test(msg)) {
      return new HttpError(
        "Groq free-tier rate limit exceeded. Please wait a moment and try again.",
        429,
        { code: "AI_RATE_LIMITED" },
      );
    }

    if (/api[_ -]?key|groq|gsk_|401|403/i.test(msg)) {
      return new HttpError(
        "Groq AI authentication failed. Verify the server GROQ_API_KEY configuration.",
        502,
        { code: "AI_AUTH_FAILED" },
      );
    }
  }

  return new HttpError(
    "Unable to complete AI provider request right now. Please try again.",
    502,
    { code: "AI_PROVIDER_ERROR" },
  );
}

export function sanitizeToolErrorMessage(error: unknown): string {
  if (error instanceof HttpError) {
    return error.message;
  }
  if (
    APICallError.isInstance(error) ||
    RetryError.isInstance(error) ||
    LoadAPIKeyError.isInstance(error) ||
    (error instanceof Error &&
      /TimeoutError|AbortError|fetch failed|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|rate.?limit|api[_ -]?key|gsk_|model/i.test(
        `${error.name} ${error.message}`,
      ))
  ) {
    return mapGroqProviderError(error).message;
  }
  if (error instanceof Error) {
    const msg = error.message.replace(TOKEN_VALUE_PATTERN, "[REDACTED]");
    return msg.slice(0, 300);
  }
  return "An unexpected error occurred while processing your request.";
}
